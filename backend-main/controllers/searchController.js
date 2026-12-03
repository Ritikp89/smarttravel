const Activity = require('../models/Activity');
const Destination = require('../models/Destination');
const Trip = require('../models/Trip');
const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { escapeRegex, searchTerms } = require('../services/searchService');

const BUDGET_LEVELS = new Set(['budget', 'mid', 'luxury']);

const parseSearchFilters = (query) => {
  const budgetLevel = typeof query.budgetLevel === 'string' ? query.budgetLevel : 'mid';
  if (!BUDGET_LEVELS.has(budgetLevel)) throw new ApiError(400, 'Choose a valid budget style');

  const durationDays = query.durationDays == null || query.durationDays === ''
    ? 5
    : Number(query.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 30) {
    throw new ApiError(400, 'Trip length must be between 1 and 30 days');
  }

  const maxBudget = query.maxBudget == null || query.maxBudget === ''
    ? null
    : Number(query.maxBudget);
  if (maxBudget != null && (!Number.isFinite(maxBudget) || maxBudget <= 0)) {
    throw new ApiError(400, 'Maximum total budget must be greater than zero');
  }

  const travelType = typeof query.travelType === 'string' ? query.travelType.trim() : '';
  if (travelType.length > 50) throw new ApiError(400, 'Travel type must be 50 characters or fewer');

  return { budgetLevel, durationDays, maxBudget, travelType };
};

const search = asyncHandler(async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length < 2) throw new ApiError(400, 'Enter at least two characters to search');
  if (query.length > 100) throw new ApiError(400, 'Search queries must be 100 characters or fewer');

  const filters = parseSearchFilters(req.query);
  const patterns = searchTerms(query).map((term) => new RegExp(escapeRegex(term), 'i'));
  const destinationConditions = patterns.flatMap((pattern) => [
    { name: pattern },
    { country: pattern },
    { tagline: pattern },
    { tags: pattern },
  ]);
  const activityConditions = patterns.flatMap((pattern) => [
    { name: pattern },
    { category: pattern },
    { description: pattern },
    { neighborhood: pattern },
  ]);

  const destinationFilter = { $or: destinationConditions };
  if (filters.travelType) destinationFilter.tags = filters.travelType;
  if (filters.maxBudget) {
    destinationFilter[`dailyCost.${filters.budgetLevel}`] = {
      $lte: filters.maxBudget / filters.durationDays,
    };
  }

  const destinations = await Destination.find(destinationFilter)
      .select('name slug country region image tagline tags bestMonths coordinates dailyCost rating popularity')
      .sort({ popularity: -1 })
      .limit(12)
      .lean();

  const activityFilter = { $or: activityConditions };
  if (filters.travelType && Activity.CATEGORIES.includes(filters.travelType)) {
    activityFilter.category = filters.travelType;
  } else if (filters.travelType) {
    activityFilter.destination = { $in: destinations.map((destination) => destination._id) };
  }

  const activities = await Activity.find(activityFilter)
      .select('name category description neighborhood coordinates destination durationHours cost rating')
      .populate('destination', 'name slug country region image tagline tags bestMonths coordinates dailyCost rating popularity')
      .sort({ rating: -1 })
      .limit(16)
      .lean();

  let trips = [];
  if (req.user) {
    const destinationIds = destinations.map((destination) => destination._id);
    const tripConditions = patterns.map((pattern) => ({ title: pattern }));
    if (destinationIds.length) tripConditions.push({ destination: { $in: destinationIds } });

    trips = await Trip.find({
      $or: [
        { user: req.user._id },
        { members: req.user._id },
      ],
      $and: [{ $or: tripConditions }],
    })
      .select('title destination startDate endDate status')
      .populate('destination', 'name slug country')
      .sort({ startDate: 1 })
      .limit(10)
      .lean();
  }

  res.json({ query, destinations, activities, trips, filters });
});

module.exports = { search, parseSearchFilters };
