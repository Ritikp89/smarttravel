const Activity = require('../models/Activity');
const { convertAmount, normalizeCurrency, RATES_FROM_USD } = require('./currencyService');
const {
  DEFAULT_DAILY_COST_USD,
  dailyCostFor,
  dailyCostsForCountry,
} = require('./destinationCostService');
const { haversineKm } = require('./mapsService');
const { estimateEconomyReturnFare, isSameCity } = require('./travelCostService');

const BUDGET_MODES = ['budget', 'mid', 'luxury'];
const RANGE_FACTORS = { low: 0.8, typical: 1, high: 1.25 };
const VEHICLE_CAPACITY = 4;
const ROOM_OCCUPANCY = 2;
const SPLIT = {
  budget: { accommodation: 0.4, food: 0.32, transport: 0.13, misc: 0.15 },
  mid: { accommodation: 0.45, food: 0.28, transport: 0.12, misc: 0.15 },
  luxury: { accommodation: 0.52, food: 0.25, transport: 0.1, misc: 0.13 },
};
const ACTIVITY_UNIT_LABELS = {
  per_person: 'person',
  per_group: 'group',
  per_room: 'room',
  per_vehicle: 'vehicle',
  per_ticket: 'ticket',
  per_day: 'day',
};

const GENERATED_PLACEHOLDERS = new Set([
  'Morning landmark walk',
  'Breakfast at a local market',
  'Local history museum',
  'Lunch tasting route',
  'Scenic neighbourhood walk',
  'Central shopping and craft streets',
  'Sunset viewpoint stop',
  'Evening culture experience',
  'Popular attraction visit',
  'Coffee and dessert break',
  'Garden or park visit',
  'Local evening show',
  'Historic walking route',
  'Local market lunch',
  'Architecture highlights',
  'Art and gallery stop',
  'Riverside or waterfront walk',
  'Local craft experience',
  'Traditional performance',
  'Viewpoint and photo stop',
  'Explore the city centre',
  'Local food walk',
  'Park and neighbourhood walk',
  'Museum or cultural visit',
  'Sunset viewpoint',
]);

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const validMode = (mode) => BUDGET_MODES.includes(mode) ? mode : 'mid';

const preciseConvert = (amount, fromCurrency, toCurrency) => {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);
  const value = Number(amount) || 0;
  return from === to ? value : (value / RATES_FROM_USD[from]) * RATES_FROM_USD[to];
};

const makeRange = (amount, isEstimate = true) => ({
  low: roundMoney(amount * (isEstimate ? RANGE_FACTORS.low : 1)),
  typical: roundMoney(amount),
  high: roundMoney(amount * (isEstimate ? RANGE_FACTORS.high : 1)),
});

const getQuantity = (unit, travelers, days, rooms, activity = {}) => {
  switch (unit) {
    case 'per_person':
    case 'per_ticket':
      return travelers;
    case 'per_group':
      return Math.ceil(travelers / Math.max(1, Number(activity.groupSize) || travelers));
    case 'per_room':
      return rooms;
    case 'per_vehicle':
      return Math.ceil(travelers / Math.max(1, Number(activity.vehicleCapacity) || VEHICLE_CAPACITY));
    case 'per_day':
      return days;
    default:
      return travelers;
  }
};

const isGeneratedPlaceholder = (activity) =>
  activity.pricing?.source === 'Generated itinerary placeholder' ||
  (!activity.pricing?.status && GENERATED_PLACEHOLDERS.has(activity.name));

const activityPrice = (activity) => {
  const pricing = activity.pricing || {};
  if (pricing.status === 'unavailable' || isGeneratedPlaceholder(activity)) {
    return {
      status: 'unavailable',
      amount: 0,
      currency: pricing.currency || 'USD',
      unit: pricing.unit || 'per_person',
      source: pricing.source || 'Price unavailable; itinerary placeholder is not a priced attraction',
      priceDate: pricing.priceDate || null,
      confidence: 'low',
      isEstimate: true,
    };
  }

  if (pricing.status === 'free' || (!pricing.status && Number(activity.cost) === 0)) {
    return {
      status: 'free',
      amount: 0,
      currency: pricing.currency || 'USD',
      unit: pricing.unit || 'per_person',
      source: pricing.source || 'Activity catalogue free-entry marker',
      priceDate: pricing.priceDate || null,
      confidence: pricing.confidence || 'low',
      isEstimate: !pricing.verified,
    };
  }

  const amount = pricing.amount == null ? Number(activity.cost) : Number(pricing.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    return {
      status: 'unavailable',
      amount: 0,
      currency: pricing.currency || 'USD',
      unit: pricing.unit || 'per_person',
      source: pricing.source || 'No usable price supplied',
      priceDate: pricing.priceDate || null,
      confidence: 'low',
      isEstimate: true,
    };
  }

  const currency = normalizeCurrency(pricing.currency || 'USD');
  const confidence = pricing.confidence || (pricing.verified ? 'high' : 'low');
  return {
    status: amount === 0 ? 'free' : 'priced',
    amount: preciseConvert(amount, currency, 'USD'),
    currency,
    unit: pricing.unit || 'per_person',
    source: pricing.source || (pricing.amount == null
      ? 'Legacy activity catalogue cost (assumed USD per person)'
      : 'Activity price supplied without a verifiable source'),
    priceDate: pricing.priceDate || null,
    confidence,
    isEstimate: !pricing.verified,
    packageKey: pricing.packageKey || activity.packageKey || '',
    groupSize: pricing.groupSize,
    vehicleCapacity: pricing.vehicleCapacity,
  };
};

const getItineraryActivities = async (itinerary, activityRecords) => {
  if (activityRecords !== undefined) return activityRecords;
  const ids = [...new Set((itinerary?.days || [])
    .flatMap((day) => day.slots || [])
    .map((slot) => slot.activity?._id || slot.activity)
    .filter(Boolean)
    .map(String))];
  if (!ids.length) return [];
  return Activity.find({ _id: { $in: ids } })
    .select('name category cost pricing packageKey')
    .lean();
};

const activityLine = async ({ itinerary, activityRecords, travelers, days, rooms }) => {
  const slots = (itinerary?.days || []).flatMap((day) => day.slots || []);
  const uniqueIds = [...new Set(slots
    .map((slot) => slot.activity?._id || slot.activity)
    .filter(Boolean)
    .map(String))];
  const activities = await getItineraryActivities(itinerary, activityRecords);
  const byId = new Map(activities.map((activity) => [String(activity._id), activity]));
  const seenPackages = new Set();
  const details = [];

  for (const id of uniqueIds) {
    const activity = byId.get(id);
    if (!activity) {
      details.push({
        label: 'Activity price unavailable',
        amount: 0,
        quantity: 0,
        unit: 'per_person',
        unitPrice: 0,
        priceCurrency: 'USD',
        source: 'Activity record unavailable',
        priceDate: null,
        confidence: 'low',
        isEstimate: true,
        status: 'unavailable',
      });
      continue;
    }

    if (activity.category === 'food' || activity.category === 'shopping') {
      details.push({
        label: activity.name,
        amount: 0,
        quantity: 0,
        unit: 'per_person',
        unitPrice: 0,
        priceCurrency: 'USD',
        source: activity.category === 'food'
          ? 'Meal spending is included in the food allowance'
          : 'Optional shopping is included in the miscellaneous allowance',
        priceDate: null,
        confidence: 'low',
        isEstimate: true,
        status: 'included',
      });
      continue;
    }

    const price = activityPrice(activity);
    const duplicatePackage = price.packageKey && seenPackages.has(price.packageKey);
    if (price.packageKey && !duplicatePackage) seenPackages.add(price.packageKey);

    const quantity = price.status === 'priced' && !duplicatePackage
      ? getQuantity(price.unit, travelers, days, rooms, price)
      : 0;
    const unitPrice = price.amount;
    const amount = roundMoney(unitPrice * quantity);
    details.push({
      label: activity.name,
      amount,
      quantity,
      unit: price.unit,
      unitLabel: ACTIVITY_UNIT_LABELS[price.unit] || price.unit,
      unitPrice: roundMoney(unitPrice),
      priceCurrency: 'USD',
      source: duplicatePackage
        ? `Included in package ${price.packageKey}`
        : price.source,
      priceDate: price.priceDate,
      confidence: price.confidence,
      isEstimate: price.isEstimate,
      status: duplicatePackage ? 'included' : price.status,
      range: makeRange(amount, price.isEstimate && !duplicatePackage),
    });
  }

  const amount = roundMoney(details.reduce((sum, item) => sum + item.amount, 0));
  const range = ['low', 'typical', 'high'].reduce((result, key) => {
    result[key] = roundMoney(details.reduce((sum, item) => sum + (item.range?.[key] ?? item.amount), 0));
    return result;
  }, {});
  const payable = details.filter((item) => item.status === 'priced').length;
  const free = details.filter((item) => item.status === 'free').length;
  const unavailable = details.filter((item) => item.status === 'unavailable').length;
  const included = details.filter((item) => item.status === 'included').length;
  const parts = [`${payable} priced`, `${free} free`];
  if (unavailable) parts.push(`${unavailable} unavailable`);
  if (included) parts.push(`${included} covered elsewhere`);

  return {
    category: 'activities',
    label: details.length ? `${uniqueIds.length} planned activities: ${parts.join(', ')}` : 'No itinerary activities selected',
    amount,
    range,
    quantity: payable,
    unit: 'activity',
    unitPrice: null,
    priceCurrency: 'USD',
    priceSource: 'Activity catalogue; unverified prices are estimates',
    priceDate: null,
    confidence: details.some((item) => item.confidence === 'low') ? 'low' : 'medium',
    isEstimate: details.some((item) => item.isEstimate),
    source: 'estimated',
    details,
  };
};

const makeAllowanceLine = ({ category, label, amount, unit, unitLabel, quantity, unitPrice, source }) => {
  const value = roundMoney(amount);
  return {
    category,
    label,
    amount: value,
    range: makeRange(value),
    unit,
    unitLabel,
    quantity,
    unitPrice: roundMoney(unitPrice),
    priceCurrency: 'USD',
    priceSource: source,
    priceDate: null,
    confidence: 'low',
    isEstimate: true,
    source: 'estimated',
    details: [{
      label,
      amount: value,
      range: makeRange(value),
      quantity,
      unit,
      unitLabel,
      unitPrice: roundMoney(unitPrice),
      priceCurrency: 'USD',
      source,
      priceDate: null,
      confidence: 'low',
      isEstimate: true,
      status: 'estimated',
    }],
  };
};

const manualLine = (line) => {
  const amount = Number(line.amount) || 0;
  return {
    ...line,
    source: 'manual',
    range: { low: amount, typical: amount, high: amount },
    priceSource: 'Entered by traveler',
    priceDate: line.priceDate || null,
    confidence: 'high',
    isEstimate: false,
    details: [{
      label: line.label || 'Manual amount',
      amount,
      range: { low: amount, typical: amount, high: amount },
      quantity: 1,
      unit: 'per_group',
      unitLabel: 'group',
      unitPrice: amount,
      priceCurrency: line.priceCurrency || 'USD',
      source: 'Entered by traveler',
      priceDate: line.priceDate || null,
      confidence: 'high',
      isEstimate: false,
      status: 'manual',
    }],
  };
};

const estimateBudget = async ({
  trip,
  destination,
  itinerary,
  existingLines = [],
  originCity = '',
  homeCity = '',
  originCountry = '',
  originCoordinates,
  budgetLevel,
  activityRecords,
}) => {
  const localTrip = isSameCity(homeCity, destination?.name);
  const level = validMode(budgetLevel || trip.budgetLevel);
  const daily = dailyCostFor(destination, level)
    ?? dailyCostsForCountry(destination?.country)[level]
    ?? DEFAULT_DAILY_COST_USD.mid;
  const split = SPLIT[level];
  const days = Math.max(1, Number(trip.days) || 1);
  const nights = Math.max(0, days - 1);
  const travelers = Math.max(1, Number(trip.travelers) || 1);
  const rooms = Math.ceil(travelers / ROOM_OCCUPANCY);
  const roomNights = rooms * nights;
  const lines = [];

  const roomNightPrice = daily * split.accommodation * ROOM_OCCUPANCY;
  lines.push(makeAllowanceLine({
    category: 'accommodation',
    label: localTrip
      ? 'Home city: accommodation excluded'
      : `${rooms} room${rooms === 1 ? '' : 's'} × ${nights} night${nights === 1 ? '' : 's'}`,
    amount: localTrip ? 0 : roomNightPrice * roomNights,
    unit: 'per_room',
    unitLabel: 'room-night',
    quantity: localTrip ? 0 : roomNights,
    unitPrice: localTrip ? 0 : roomNightPrice,
    source: localTrip
      ? 'Home-city rule; no accommodation charged'
      : 'Derived room-night estimate from destination daily-cost catalogue',
  }));

  const foodAllowance = daily * split.food;
  lines.push(makeAllowanceLine({
    category: 'food',
    label: `${travelers} travellers × ${days} days`,
    amount: foodAllowance * travelers * days,
    unit: 'per_person',
    unitLabel: 'person-day',
    quantity: travelers * days,
    unitPrice: foodAllowance,
    source: 'Derived meal allowance from destination daily-cost catalogue',
  }));

  lines.push(await activityLine({ itinerary, activityRecords, travelers, days, rooms }));

  const vehicles = Math.ceil(travelers / VEHICLE_CAPACITY);
  const vehicleDayPrice = daily * split.transport * ROOM_OCCUPANCY;
  lines.push(makeAllowanceLine({
    category: 'transport',
    label: `${vehicles} shared vehicle${vehicles === 1 ? '' : 's'} × ${days} days`,
    amount: vehicleDayPrice * vehicles * days,
    unit: 'per_vehicle',
    unitLabel: 'vehicle-day',
    quantity: vehicles * days,
    unitPrice: vehicleDayPrice,
    source: 'Shared vehicle/day allowance derived from destination daily-cost catalogue',
  }));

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
    ? 'Home city: flights excluded'
    : farePerTraveler != null
      ? `Approximate return fare from ${originCity}; verify before booking`
      : originCity
        ? `No route price available from ${originCity}`
        : 'No origin supplied; flights excluded';
  const flightAmount = localTrip || farePerTraveler == null ? 0 : farePerTraveler * travelers;
  const manualFlights = existingLines.find((line) => line.category === 'flights' && line.source === 'manual');
  lines.push(manualFlights
    ? manualLine({ ...manualFlights, label: localTrip ? manualFlights.label : flightLabel })
    : makeAllowanceLine({
      category: 'flights',
      label: flightLabel,
      amount: flightAmount,
      unit: 'per_person',
      unitLabel: 'person',
      quantity: flightAmount ? travelers : 0,
      unitPrice: flightAmount ? farePerTraveler : 0,
      source: farePerTraveler == null
        ? 'No verifiable route fare available; excluded'
        : 'Approximate economy return fare from route-distance model',
    }));

  const miscAllowance = daily * split.misc;
  lines.push(makeAllowanceLine({
    category: 'misc',
    label: `${travelers} travellers × ${days} days`,
    amount: miscAllowance * travelers * days,
    unit: 'per_person',
    unitLabel: 'person-day',
    quantity: travelers * days,
    unitPrice: miscAllowance,
    source: 'Derived incidental allowance from destination daily-cost catalogue',
  }));

  const manualByCategory = new Map(existingLines
    .filter((line) => line.source === 'manual')
    .map((line) => [line.category, line]));
  const withOverrides = lines.map((line) => {
    const override = manualByCategory.get(line.category);
    return override ? manualLine(override) : line;
  });

  return withOverrides;
};

const estimateBudgetScenarios = async (options) => {
  const activityRecords = await getItineraryActivities(options.itinerary, options.activityRecords);
  const linesByMode = {};
  for (const mode of BUDGET_MODES) {
    linesByMode[mode] = await estimateBudget({
      ...options,
      activityRecords,
      budgetLevel: mode,
    });
  }
  return {
    linesByMode,
    selectedMode: validMode(options.budgetLevel || options.trip.budgetLevel),
  };
};

const summarizeBudgetRange = (lines, travelers, days, contingencyPct = 10) => {
  const count = Math.max(1, Number(travelers) || 1);
  const dayCount = Math.max(1, Number(days) || 1);
  const rate = Math.max(0, Number(contingencyPct) || 0) / 100;
  return ['low', 'typical', 'high'].reduce((result, key) => {
    const subtotal = roundMoney(lines.reduce(
      (sum, line) => {
        const rangeAmount = Number(line.range?.[key]);
        return sum + (Number.isFinite(rangeAmount) ? rangeAmount : Number(line.amount) || 0);
      },
      0
    ));
    const contingency = roundMoney(subtotal * rate);
    const total = Math.round(subtotal + contingency);
    result[key] = {
      subtotal,
      contingency,
      total,
      perPerson: Math.round(total / count),
      perDay: Math.round(total / dayCount),
    };
    return result;
  }, {});
};

const budgetInsights = ({ budget, trip, destination, homeCity = '' }) => {
  const tips = [];
  const localTrip = isSameCity(homeCity, destination?.name);
  const level = validMode(budget.mode || trip.budgetLevel);

  if (localTrip) {
    tips.push('This is your home city, so accommodation and flights are excluded.');
  }

  if (budget.limit != null && budget.total > budget.limit) {
    tips.push(`You're about ${budget.total - budget.limit} ${budget.currency} over your limit.`);
  } else if (budget.limit != null) {
    tips.push(`You've got about ${budget.limit - budget.total} ${budget.currency} of headroom.`);
  }

  const acc = budget.lines.find((line) => line.category === 'accommodation');
  if (budget.total > 0 && acc && acc.amount / budget.total > 0.5) {
    tips.push('Accommodation is over half the trip. Worth checking apartments or staying a little outside the centre.');
  }

  const flights = budget.lines.find((line) => line.category === 'flights');
  if (!localTrip && flights && flights.amount === 0) {
    tips.push('Flights are not included yet - add a route or enter a fare to see the full trip total.');
  }

  if (level !== 'budget' && destination) {
    const cheaperLevel = level === 'luxury' ? 'mid' : 'budget';
    const currentDailyCost = dailyCostFor(destination, level);
    const cheaperDailyCost = dailyCostFor(destination, cheaperLevel);
    if (currentDailyCost != null && cheaperDailyCost != null) {
      const saving = convertAmount(
        (currentDailyCost - cheaperDailyCost) * trip.days * trip.travelers,
        'USD',
        budget.currency
      );
      tips.push(`Switching to ${cheaperLevel} travel style may save around ${saving} ${budget.currency}.`);
    }
  }

  return tips;
};

module.exports = {
  BUDGET_MODES,
  SPLIT,
  activityPrice,
  estimateBudget,
  estimateBudgetScenarios,
  getQuantity,
  budgetInsights,
  summarizeBudgetRange,
};
