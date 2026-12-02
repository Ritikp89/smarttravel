const Trip = require('../models/Trip');
const Budget = require('../models/Budget');
const Itinerary = require('../models/Itinerary');
const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const {
  BUDGET_MODES,
  estimateBudgetScenarios,
  budgetInsights,
  summarizeBudgetRange,
} = require('../services/budgetService');
const { normalizeCurrency, convertAmount } = require('../services/currencyService');
const { searchDestinationCatalog } = require('../services/mapsService');

const parseLimit = (value) => {
  if (value === null || value === '') return undefined;
  const limit = Number(value);
  if (!Number.isFinite(limit) || limit < 0) throw new ApiError(400, 'Budget ceiling must be a non-negative number');
  return limit;
};

const parseContingency = (value) => {
  const percentage = Number(value);
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new ApiError(400, 'Contingency must be between 0 and 100 percent');
  }
  return percentage;
};

const parseMode = (value, fallback = 'mid') => {
  const aliases = { 'mid-range': 'mid', premium: 'luxury' };
  const mode = aliases[String(value || '').trim().toLowerCase()] || String(value || fallback).trim().toLowerCase();
  if (!BUDGET_MODES.includes(mode)) {
    throw new ApiError(400, 'Budget mode must be Budget, Mid-range, or Premium');
  }
  return mode;
};

const convertIfNeeded = (amount, fromCurrency, toCurrency) =>
  normalizeCurrency(fromCurrency) === normalizeCurrency(toCurrency)
    ? Number(amount)
    : convertAmount(amount, fromCurrency, toCurrency);

const convertRange = (range, fromCurrency, toCurrency) => {
  if (!range) return range;
  return Object.fromEntries(['low', 'typical', 'high'].map((key) => [
    key,
    convertIfNeeded(range[key], fromCurrency, toCurrency),
  ]));
};

const convertLineCurrency = (line, fromCurrency, toCurrency) => {
  const value = typeof line.toObject === 'function' ? line.toObject() : line;
  return {
    ...value,
    amount: convertIfNeeded(value.amount, fromCurrency, toCurrency),
    unitPrice: value.unitPrice == null
      ? value.unitPrice
      : convertIfNeeded(value.unitPrice, fromCurrency, toCurrency),
    priceCurrency: toCurrency,
    range: convertRange(value.range, fromCurrency, toCurrency),
    details: (value.details || []).map((detail) => ({
      ...detail,
      amount: convertIfNeeded(detail.amount, fromCurrency, toCurrency),
      unitPrice: detail.unitPrice == null
        ? detail.unitPrice
        : convertIfNeeded(detail.unitPrice, fromCurrency, toCurrency),
      priceCurrency: toCurrency,
      range: convertRange(detail.range, fromCurrency, toCurrency),
    })),
  };
};

const manualLinesForCurrency = (lines, fromCurrency, toCurrency) =>
  lines
    .filter((line) => line.source === 'manual')
    .map((line) => convertLineCurrency(line, fromCurrency, toCurrency));

const assertLineAmount = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Budget line amount must be a non-negative number');
  return amount;
};

const setManualLine = (lines, incoming, currency) => {
  const amount = assertLineAmount(incoming.amount);
  const index = lines.findIndex((line) => line.category === incoming.category);
  const previous = index >= 0 ? lines[index] : {};
  const label = incoming.label === undefined ? previous.label : incoming.label;
  const detail = {
    label: label || 'Manual amount',
    amount,
    range: { low: amount, typical: amount, high: amount },
    quantity: 1,
    unit: 'per_group',
    unitLabel: 'group',
    unitPrice: amount,
    priceCurrency: currency,
    source: 'Entered by traveler',
    priceDate: new Date(),
    confidence: 'high',
    isEstimate: false,
    status: 'manual',
  };
  const manual = {
    ...previous,
    category: incoming.category,
    label,
    amount,
    range: { low: amount, typical: amount, high: amount },
    quantity: 1,
    unit: 'per_group',
    unitLabel: 'group',
    unitPrice: amount,
    priceCurrency: currency,
    priceSource: 'Entered by traveler',
    priceDate: detail.priceDate,
    confidence: 'high',
    isEstimate: false,
    details: [detail],
    source: 'manual',
  };
  if (index >= 0) lines[index] = manual;
  else lines.push(manual);
};

const ownTrip = async (id, userId) => {
  const trip = await Trip.findOne({ _id: id, user: userId }).populate('destination');
  if (!trip) throw new ApiError(404, "Couldn't find that trip");
  return trip;
};

const estimateInCurrency = async ({
  trip,
  itinerary,
  manualLines,
  currency,
  budgetLevel,
  originCity,
  homeCity,
  originCountry,
}) => {
  let originCoordinates;
  if (originCity) {
    const query = [originCity, originCountry].filter(Boolean).join(', ');
    const places = searchDestinationCatalog(query);
    const countryMatches = originCountry
      ? places.filter((place) => place.country?.toLowerCase() === originCountry.toLowerCase())
      : places;
    const normalizedCity = originCity.trim().toLowerCase();
    const origin = countryMatches.find((place) => place.city?.trim().toLowerCase() === normalizedCity)
      || countryMatches[0];
    if (origin
      && origin.lat != null
      && origin.lng != null
      && Number.isFinite(Number(origin.lat))
      && Number.isFinite(Number(origin.lng))) {
      originCoordinates = { lat: Number(origin.lat), lng: Number(origin.lng) };
      originCountry = origin.country || originCountry;
    }
  }

  const estimates = await estimateBudgetScenarios({
    trip,
    destination: trip.destination,
    itinerary,
    existingLines: manualLines,
    budgetLevel,
    originCity,
    homeCity,
    originCountry,
    originCoordinates,
  });
  const linesByMode = Object.fromEntries(BUDGET_MODES.map((mode) => [
    mode,
    estimates.linesByMode[mode].map((line) => (
      line.source === 'manual'
        ? line
        : convertLineCurrency(line, 'USD', currency)
    )),
  ]));

  return { mode: estimates.selectedMode, linesByMode };
};

const summarizeScenarios = (linesByMode, trip, contingencyPct) =>
  BUDGET_MODES.map((mode) => ({
    mode,
    ...summarizeBudgetRange(linesByMode[mode], trip.travelers, trip.days, contingencyPct),
  }));

const profileValues = (trip, user) => ({
  originCity: trip.originCity?.trim() || user.preferences?.homeCity?.trim() || '',
  homeCity: user.preferences?.homeCity?.trim() || '',
  originCountry: user.preferences?.homeCountry?.trim() || '',
});

// POST /api/trips/:tripId/budget - estimate (or re-estimate, keeping manual lines)
const estimate = asyncHandler(async (req, res) => {
  const trip = await ownTrip(req.params.tripId, req.user._id);
  const [itinerary, existing] = await Promise.all([
    Itinerary.findOne({ trip: trip._id }).lean(),
    Budget.findOne({ trip: trip._id }),
  ]);
  const previousCurrency = normalizeCurrency(existing?.currency || 'USD');
  const targetCurrency = normalizeCurrency(
    req.body.currency || req.user.preferences?.currency || existing?.currency || 'INR'
  );
  const manualLines = manualLinesForCurrency(existing?.lines || [], previousCurrency, targetCurrency);
  const mode = parseMode(req.body.budgetLevel || req.body.mode, existing?.mode || trip.budgetLevel);
  const contingencyPct = req.body.contingencyPct === undefined
    ? existing?.contingencyPct ?? 10
    : parseContingency(req.body.contingencyPct);
  let limit;
  if (req.body.limit !== undefined) {
    limit = parseLimit(req.body.limit);
  } else if (existing?.limit != null) {
    limit = convertIfNeeded(existing.limit, previousCurrency, targetCurrency);
  }
  const estimates = await estimateInCurrency({
    trip,
    itinerary,
    manualLines,
    currency: targetCurrency,
    budgetLevel: mode,
    ...profileValues(trip, req.user),
  });
  const budget = existing || new Budget({ trip: trip._id, user: req.user._id });
  budget.lines = estimates.linesByMode[estimates.mode];
  budget.scenarios = summarizeScenarios(estimates.linesByMode, trip, contingencyPct);
  budget.mode = estimates.mode;
  budget.currency = targetCurrency;
  budget.limit = limit;
  budget.contingencyPct = contingencyPct;
  budget.estimatedAt = new Date();
  budget.recalculate(trip.travelers, trip.days);
  await budget.save();

  res.status(existing ? 200 : 201).json({
    budget,
    insights: budgetInsights({
      budget,
      trip,
      destination: trip.destination,
      homeCity: req.user.preferences?.homeCity?.trim() || '',
    }),
  });
});

// GET /api/trips/:tripId/budget - refresh estimates from the current itinerary
const getBudget = asyncHandler(async (req, res) => {
  const trip = await ownTrip(req.params.tripId, req.user._id);
  const budget = await Budget.findOne({ trip: trip._id });
  if (!budget) throw new ApiError(404, 'No budget yet - run an estimate first');

  const itinerary = await Itinerary.findOne({ trip: trip._id }).lean();
  const currency = normalizeCurrency(budget.currency);
  const manualLines = manualLinesForCurrency(budget.lines, currency, currency);
  const mode = parseMode(budget.mode, trip.budgetLevel);
  const estimates = await estimateInCurrency({
    trip,
    itinerary,
    manualLines,
    currency,
    budgetLevel: mode,
    ...profileValues(trip, req.user),
  });
  budget.lines = estimates.linesByMode[estimates.mode];
  budget.scenarios = summarizeScenarios(estimates.linesByMode, trip, budget.contingencyPct);
  budget.mode = estimates.mode;
  budget.recalculate(trip.travelers, trip.days);
  budget.estimatedAt = new Date();
  await budget.save();

  res.json({
    budget,
    insights: budgetInsights({
      budget,
      trip,
      destination: trip.destination,
      homeCity: req.user.preferences?.homeCity?.trim() || '',
    }),
  });
});

// PUT /api/trips/:tripId/budget
// body: { limit?, contingencyPct?, currency?, budgetLevel?, lines?: [{ category, amount, label? }] }
const updateBudget = asyncHandler(async (req, res) => {
  const trip = await ownTrip(req.params.tripId, req.user._id);
  const budget = await Budget.findOne({ trip: trip._id });
  if (!budget) throw new ApiError(404, 'No budget yet - run an estimate first');

  const { limit, contingencyPct, currency, lines } = req.body;
  const previousCurrency = normalizeCurrency(budget.currency);
  const targetCurrency = currency ? normalizeCurrency(currency) : previousCurrency;
  let targetLimit = budget.limit == null
    ? undefined
    : convertIfNeeded(budget.limit, previousCurrency, targetCurrency);
  if (limit !== undefined) {
    const parsedLimit = parseLimit(limit);
    targetLimit = parsedLimit === undefined
      ? undefined
      : convertIfNeeded(parsedLimit, previousCurrency, targetCurrency);
  }
  const targetContingency = contingencyPct === undefined
    ? budget.contingencyPct
    : parseContingency(contingencyPct);
  const mode = parseMode(req.body.budgetLevel || req.body.mode, budget.mode || trip.budgetLevel);
  const itinerary = await Itinerary.findOne({ trip: trip._id }).lean();
  const manualLines = manualLinesForCurrency(budget.lines, previousCurrency, targetCurrency);
  const estimates = await estimateInCurrency({
    trip,
    itinerary,
    manualLines,
    currency: targetCurrency,
    budgetLevel: mode,
    ...profileValues(trip, req.user),
  });

  if (Array.isArray(lines)) {
    lines.forEach((incoming) => {
      if (!['accommodation', 'food', 'activities', 'transport', 'flights', 'misc'].includes(incoming.category)) {
        throw new ApiError(400, 'Unknown budget category');
      }
      BUDGET_MODES.forEach((budgetMode) => setManualLine(estimates.linesByMode[budgetMode], incoming, targetCurrency));
    });
  }

  budget.lines = estimates.linesByMode[estimates.mode];
  budget.scenarios = summarizeScenarios(estimates.linesByMode, trip, targetContingency);
  budget.mode = estimates.mode;
  budget.limit = targetLimit;
  budget.contingencyPct = targetContingency;
  budget.currency = targetCurrency;
  budget.recalculate(trip.travelers, trip.days);
  await budget.save();

  res.json({
    budget,
    insights: budgetInsights({
      budget,
      trip,
      destination: trip.destination,
      homeCity: req.user.preferences?.homeCity?.trim() || '',
    }),
  });
});

// POST /api/trips/:tripId/budget/lines/:category/reset - drop a manual override
const resetLine = asyncHandler(async (req, res) => {
  const trip = await ownTrip(req.params.tripId, req.user._id);
  const budget = await Budget.findOne({ trip: trip._id });
  if (!budget) throw new ApiError(404, 'No budget yet');

  const itinerary = await Itinerary.findOne({ trip: trip._id }).lean();
  if (!budget.lines.some((line) => line.category === req.params.category)) {
    throw new ApiError(404, 'Unknown budget line');
  }
  const currency = normalizeCurrency(budget.currency);
  const manualLines = manualLinesForCurrency(
    budget.lines.filter((line) => !(line.category === req.params.category && line.source === 'manual')),
    currency,
    currency
  );
  const estimates = await estimateInCurrency({
    trip,
    itinerary,
    manualLines,
    currency,
    budgetLevel: parseMode(budget.mode, trip.budgetLevel),
    ...profileValues(trip, req.user),
  });
  budget.lines = estimates.linesByMode[estimates.mode];
  budget.scenarios = summarizeScenarios(estimates.linesByMode, trip, budget.contingencyPct);
  budget.mode = estimates.mode;
  budget.recalculate(trip.travelers, trip.days);
  budget.estimatedAt = new Date();
  await budget.save();

  res.json({
    budget,
    insights: budgetInsights({
      budget,
      trip,
      destination: trip.destination,
      homeCity: req.user.preferences?.homeCity?.trim() || '',
    }),
  });
});

module.exports = { estimate, getBudget, updateBudget, resetLine };
