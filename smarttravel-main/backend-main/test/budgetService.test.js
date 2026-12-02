const test = require('node:test');
const assert = require('node:assert/strict');
const { budgetInsights, estimateBudget, fitBudgetToLimit } = require('../services/budgetService');

test('estimates with the fallback daily cost when a trip destination is missing', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: null,
    itinerary: null,
  });

  assert.equal(lines.find((line) => line.category === 'accommodation').amount, 80);
});

test('uses the Indian middle-range estimate for India destinations without a city override', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'mid', days: 1, travelers: 1 },
    destination: {
      slug: 'world-jaipur',
      country: 'India',
      dailyCost: { mid: 120 },
    },
    itinerary: null,
  });

  assert.equal(lines.find((line) => line.category === 'accommodation').amount, 40);
});

test('uses the lowest local budget and excludes lodging and flights when home and destination cities match', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'luxury', days: 2, travelers: 1 },
    destination: {
      name: 'Montréal',
      country: 'Canada',
      dailyCost: { budget: 30, mid: 100, luxury: 300 },
    },
    homeCity: 'montreal',
    itinerary: null,
  });

  assert.equal(lines.find((line) => line.category === 'food').amount, 20);
  assert.equal(lines.find((line) => line.category === 'accommodation').amount, 0);
  assert.equal(lines.find((line) => line.category === 'flights').amount, 0);
});

test('keeps manual lodging and flight costs for a local trip', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: {
      name: 'Mumbai',
      country: 'India',
      dailyCost: { budget: 25, mid: 55, luxury: 280 },
    },
    homeCity: 'Mumbai',
    existingLines: [
      { category: 'accommodation', amount: 150, source: 'manual' },
      { category: 'flights', amount: 80, source: 'manual' },
    ],
    itinerary: null,
  });

  assert.equal(lines.find((line) => line.category === 'accommodation').amount, 150);
  assert.equal(lines.find((line) => line.category === 'flights').amount, 80);
});

test('does not warn local travelers that a flight cost is missing', () => {
  const tips = budgetInsights({
    budget: {
      limit: null,
      total: 100,
      currency: 'INR',
      lines: [{ category: 'flights', amount: 0 }],
      contingencyPct: 10,
    },
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: { name: 'Mumbai' },
    homeCity: 'Bombay',
  });

  assert.ok(!tips.some((tip) => tip.includes('Flights are not included yet')));
  assert.ok(tips.some((tip) => tip.includes('lowest budget')));
});

test('estimates an economy return flight when the home route is known', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'mid', days: 2, travelers: 2 },
    destination: {
      name: 'Destination',
      country: 'India',
      coordinates: { lat: 0, lng: 9 },
      dailyCost: { mid: 45 },
    },
    originCity: 'Home City',
    originCountry: 'India',
    originCoordinates: { lat: 0, lng: 0 },
    itinerary: null,
  });

  const flight = lines.find((line) => line.category === 'flights');
  assert.ok(flight.amount > 0);
  assert.equal(flight.source, 'estimated');
  assert.match(flight.label, /Approx\. economy return flight/);
});

test('preserves a manually entered flight price when re-estimating', async () => {
  const lines = await estimateBudget({
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: {
      name: 'Destination',
      country: 'India',
      coordinates: { lat: 0, lng: 9 },
      dailyCost: { mid: 45 },
    },
    originCity: 'Home City',
    originCountry: 'India',
    originCoordinates: { lat: 0, lng: 0 },
    existingLines: [{ category: 'flights', amount: 125, label: 'My fare', source: 'manual' }],
    itinerary: null,
  });

  const flight = lines.find((line) => line.category === 'flights');
  assert.equal(flight.amount, 125);
  assert.equal(flight.source, 'manual');
});

test('omits cheaper-tier savings when destination cost data is missing', () => {
  const tips = budgetInsights({
    budget: { limit: 100, total: 200, currency: 'USD', lines: [], contingencyPct: 10 },
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: null,
  });

  assert.ok(tips.some((tip) => tip.includes('over your limit')));
  assert.ok(!tips.some((tip) => tip.includes('Switching to')));
});

test('scales estimated categories to the ceiling and preserves manual and planned costs', () => {
  const lines = [
    { category: 'accommodation', amount: 1000, source: 'estimated' },
    { category: 'food', amount: 1000, source: 'estimated' },
    { category: 'activities', amount: 100, source: 'fixed' },
    { category: 'flights', amount: 100, source: 'manual' },
  ];

  const adjusted = fitBudgetToLimit(lines, 1100, 10);

  assert.deepEqual(adjusted.map((line) => line.amount), [400, 400, 100, 100]);
  assert.equal(Math.round(adjusted.reduce((sum, line) => sum + line.amount, 0) * 1.1), 1100);
});

test('keeps the estimate unchanged when it already fits the ceiling', () => {
  const lines = [{ category: 'food', amount: 500, source: 'estimated' }];

  assert.strictEqual(fitBudgetToLimit(lines, 600, 10), lines);
});

test('preserves fixed costs and reduces estimates to zero when fixed costs exceed the ceiling', () => {
  const lines = [
    { category: 'activities', amount: 800, source: 'fixed' },
    { category: 'flights', amount: 300, source: 'manual' },
    { category: 'food', amount: 500, source: 'estimated' },
  ];

  const adjusted = fitBudgetToLimit(lines, 1000, 10);

  assert.deepEqual(adjusted.map((line) => line.amount), [800, 300, 0]);
  assert.ok(Math.round(adjusted.reduce((sum, line) => sum + line.amount, 0) * 1.1) > 1000);
});

test('accepts zero as a ceiling without silently keeping adjustable estimates', () => {
  const adjusted = fitBudgetToLimit([{ category: 'food', amount: 50, source: 'estimated' }], 0, 10);

  assert.equal(adjusted[0].amount, 0);
});
