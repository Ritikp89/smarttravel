// Moderate per-person daily estimates for Indian destinations, in USD.
// These also override older destination records until the seed data is refreshed.
const INDIA_MID_RANGE_USD = Object.freeze({
  jaipur: 45,
  mumbai: 55,
  goa: 50,
  kerala: 55,
  ladakh: 65,
  manali: 55,
});

const DEFAULT_DAILY_COST_USD = Object.freeze({ budget: 45, mid: 90, luxury: 200 });
const INDIA_DEFAULT_DAILY_COST_USD = Object.freeze({ budget: 25, mid: 45, luxury: 130 });

const dailyCostsForCountry = (country) => (
  String(country || '').trim().toLowerCase() === 'india'
    ? INDIA_DEFAULT_DAILY_COST_USD
    : DEFAULT_DAILY_COST_USD
);

const dailyCostFor = (destination, level = 'mid') => {
  if (!destination) return undefined;
  const slug = String(destination?.slug || '').toLowerCase();
  if (level === 'mid' && String(destination?.country || '').trim().toLowerCase() === 'india') {
    return INDIA_MID_RANGE_USD[slug] ?? INDIA_DEFAULT_DAILY_COST_USD.mid;
  }
  return destination.dailyCost?.[level] ?? dailyCostsForCountry(destination.country)[level] ?? DEFAULT_DAILY_COST_USD.mid;
};

const withBudgetCosts = (destination) => {
  if (!destination) return destination;
  const value = typeof destination.toObject === 'function' ? destination.toObject() : destination;
  const mid = dailyCostFor(value, 'mid');
  if (mid == null || mid === value.dailyCost?.mid) return value;
  return { ...value, dailyCost: { ...value.dailyCost, mid } };
};

module.exports = {
  INDIA_MID_RANGE_USD,
  DEFAULT_DAILY_COST_USD,
  INDIA_DEFAULT_DAILY_COST_USD,
  dailyCostsForCountry,
  dailyCostFor,
  withBudgetCosts,
};
