const Activity = require('../models/Activity');
const { convertAmount } = require('./currencyService');
const {
  DEFAULT_DAILY_COST_USD,
  dailyCostFor,
  dailyCostsForCountry,
} = require('./destinationCostService');
const { haversineKm } = require('./mapsService');
const { estimateEconomyReturnFare, isSameCity } = require('./travelCostService');

// How a destination's daily cost splits across categories, by travel style.
// Budget travellers spend proportionally more on food and transport, luxury on the bed.
const SPLIT = {
  budget: { accommodation: 0.4, food: 0.32, transport: 0.13, misc: 0.15 },
  mid: { accommodation: 0.45, food: 0.28, transport: 0.12, misc: 0.15 },
  luxury: { accommodation: 0.52, food: 0.25, transport: 0.1, misc: 0.13 },
};

const round5 = (n) => Math.round(n / 5) * 5;
const isFixedLine = (line) =>
  line.source !== 'estimated' ||
  (line.category === 'activities' && /\bplanned activities$/.test(line.label || ''));

const fitBudgetToLimit = (lines, limit, contingencyPct = 10) => {
  if (limit == null) return lines;

  const ceiling = Number(limit);
  const contingencyRate = Number(contingencyPct);
  if (!Number.isFinite(ceiling) || ceiling < 0) throw new RangeError('Budget ceiling must be a non-negative number');
  if (!Number.isFinite(contingencyRate) || contingencyRate < 0 || contingencyRate > 100) {
    throw new RangeError('Contingency must be between 0 and 100 percent');
  }

  const multiplier = 1 + contingencyRate / 100;
  const subtotal = lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  if (Math.round(subtotal * multiplier) <= ceiling) return lines;

  const ceilingSubtotal = Math.floor((Math.floor(ceiling) / multiplier) * 100 + 1e-7) / 100;
  const fixedSubtotal = lines
    .filter(isFixedLine)
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const adjustableSubtotal = lines
    .filter((line) => !isFixedLine(line))
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  if (adjustableSubtotal <= 0) return lines;

  const available = Math.max(0, Math.floor((ceilingSubtotal - fixedSubtotal) * 100 + 1e-7) / 100);
  const scale = Math.min(1, available / adjustableSubtotal);
  return lines.map((line) => {
    if (isFixedLine(line)) return line;
    const amount = Math.floor(((Number(line.amount) || 0) * scale) * 100 + 1e-7) / 100;
    return { ...line, amount };
  });
};

/**
 * Category-based summation.
 *
 * Every line is derived from the destination's per-person daily cost at the chosen
 * budget level, scaled by travellers and nights. Activities are the exception - if an
 * itinerary exists we sum the real ticket prices; otherwise we fall back to a share of
 * the daily cost. A rough return-flight estimate is included only when a long route
 * and its home origin resolve.
 */
const estimateBudget = async ({
  trip,
  destination,
  itinerary,
  existingLines = [],
  originCity = '',
  homeCity = '',
  originCountry = '',
  originCoordinates,
}) => {
  const localTrip = isSameCity(homeCity, destination?.name);
  const level = localTrip ? 'budget' : trip.budgetLevel || 'mid';
  const daily = dailyCostFor(destination, level)
    ?? dailyCostsForCountry(destination?.country)[level]
    ?? DEFAULT_DAILY_COST_USD.mid;
  const split = SPLIT[level];
  const days = trip.days;
  const nights = Math.max(1, days - 1);
  const travelers = trip.travelers || 1;
  const rooms = Math.ceil(travelers / 2);

  const lines = [];

  lines.push({
    category: 'accommodation',
    label: localTrip
      ? 'Staying in your home city - no accommodation estimated'
      : `${nights} night${nights > 1 ? 's' : ''} × ${rooms} room${rooms > 1 ? 's' : ''}`,
    // hotel rate is roughly what 2 people would spend on accommodation share
    amount: localTrip ? 0 : round5(daily * split.accommodation * 2 * nights * rooms),
  });

  lines.push({
    category: 'food',
    label: `${days} days of meals for ${travelers}`,
    amount: round5(daily * split.food * days * travelers),
  });

  let activitiesAmount;
  let activitiesLabel;
  let activitiesSource = 'estimated';
  if (itinerary?.days?.length) {
    const ids = itinerary.days.flatMap((d) => d.slots.map((s) => s.activity));
    const acts = await Activity.find({ _id: { $in: ids } }).select('cost').lean();
    const perPerson = acts.reduce((s, a) => s + a.cost, 0);
    activitiesAmount = round5(perPerson * travelers);
    activitiesLabel = `${acts.length} planned activities`;
    activitiesSource = 'fixed';
  } else {
    activitiesAmount = round5(daily * 0.15 * days * travelers);
    activitiesLabel = 'Rough allowance - generate an itinerary for real prices';
  }
  lines.push({ category: 'activities', label: activitiesLabel, amount: activitiesAmount, source: activitiesSource });

  lines.push({
    category: 'transport',
    label: 'Getting around locally',
    amount: round5(daily * split.transport * days * travelers),
  });

  // keep anything the user already entered by hand
  const distanceKm = originCoordinates && destination?.coordinates
    ? haversineKm(originCoordinates, destination.coordinates)
    : null;
  const farePerTraveler = localTrip || distanceKm == null
    ? null
    : estimateEconomyReturnFare({
      distanceKm,
      originCountry,
      destinationCountry: destination?.country,
    });
  const flightLabel = localTrip
    ? 'Home city matches destination - no flight estimated'
    : farePerTraveler != null
      ? `Approx. economy return flight from ${originCity} - verify actual fare`
    : originCity
      ? `Flights from ${originCity} to ${destination?.name || 'your destination'} - enter total fare for all travelers`
      : 'Add your own - depends where you fly from';
  const manualFlights = existingLines.find((l) => l.category === 'flights' && l.source === 'manual');
  lines.push(
    manualFlights
      ? { ...manualFlights, label: localTrip ? manualFlights.label : flightLabel }
      : {
        category: 'flights',
        label: flightLabel,
        amount: farePerTraveler == null ? 0 : round5(farePerTraveler * travelers),
      }
  );

  lines.push({
    category: 'misc',
    label: 'Souvenirs, SIM card, the odd taxi',
    amount: round5(daily * split.misc * days * travelers),
  });

  // carry over any other manual overrides
  existingLines
    .filter((l) => l.source === 'manual' && l.category !== 'flights')
    .forEach((manual) => {
      const idx = lines.findIndex((l) => l.category === manual.category);
      if (idx >= 0) lines[idx] = manual;
    });

  return lines.map((l) => ({ source: 'estimated', ...l }));
};

/**
 * Compare the budget to a self-imposed limit and to the destination's cheaper tiers.
 * Returns a handful of plain-English suggestions.
 */
const budgetInsights = ({ budget, trip, destination, homeCity = '' }) => {
  const tips = [];
  const localTrip = isSameCity(homeCity, destination?.name);
  const level = localTrip ? 'budget' : trip.budgetLevel || 'mid';

  if (localTrip) {
    tips.push('This is your home city, so the lowest budget is used and estimated lodging and flights are excluded.');
  }

  if (budget.limit != null && budget.total > budget.limit) {
    const over = budget.total - budget.limit;
    tips.push(`You're about ${over} ${budget.currency} over your limit.`);

    const fixedSubtotal = budget.lines
      .filter(isFixedLine)
      .reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
    const fixedTotal = Math.round(fixedSubtotal * (1 + budget.contingencyPct / 100));
    if (fixedTotal > budget.limit) {
      tips.push(`Manual costs and planned activity prices alone exceed your ceiling by about ${fixedTotal - budget.limit} ${budget.currency}.`);
    }

    const cheaperLevel = level === 'luxury' ? 'mid' : level === 'mid' ? 'budget' : null;
    const currentDailyCost = dailyCostFor(destination, level);
    const cheaperDailyCost = dailyCostFor(destination, cheaperLevel);
    if (cheaperLevel && currentDailyCost != null && cheaperDailyCost != null) {
      const saving = convertAmount(
        (currentDailyCost - cheaperDailyCost) * trip.days * trip.travelers,
        'USD',
        budget.currency
      );
      tips.push(`Switching to ${cheaperLevel} travel style would save roughly ${saving} ${budget.currency}.`);
    }
  } else if (budget.limit != null) {
    tips.push(`You've got about ${budget.limit - budget.total} ${budget.currency} of headroom.`);
  }

  const acc = budget.lines.find((l) => l.category === 'accommodation');
  if (acc && acc.amount / budget.total > 0.5) {
    tips.push('Accommodation is over half the trip. Worth checking apartments or staying a little outside the centre.');
  }

  const flights = budget.lines.find((l) => l.category === 'flights');
  if (!localTrip && flights && flights.amount === 0) {
    tips.push('Flights are not included yet - add them to see the true total.');
  }

  return tips;
};

module.exports = { estimateBudget, budgetInsights, fitBudgetToLimit, SPLIT };
