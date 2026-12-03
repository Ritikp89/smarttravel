const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const Budget = require('../models/Budget');
const { convertAmount } = require('../services/currencyService');
const {
  activityPrice,
  budgetInsights,
  estimateBudget,
  estimateBudgetScenarios,
  getQuantity,
  summarizeBudgetRange,
} = require('../services/budgetService');

const manaliTrip = { budgetLevel: 'mid', days: 5, travelers: 2 };
const manali = {
  name: 'Manali',
  slug: 'manali',
  country: 'India',
  dailyCost: { budget: 25, mid: 55, luxury: 220 },
};
const emptyItinerary = { days: [{ slots: [] }] };

test('calculates 2 travellers, 5 days and 4 nights using room-nights, person-days and shared vehicle-days', async () => {
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: emptyItinerary,
    activityRecords: [],
  });
  const line = (category) => lines.find((item) => item.category === category);

  assert.equal(line('accommodation').quantity, 4);
  assert.equal(line('accommodation').unitPrice, 49.5);
  assert.equal(line('accommodation').amount, 198);
  assert.equal(line('food').quantity, 10);
  assert.equal(line('food').unitPrice, 15.4);
  assert.equal(line('food').amount, 154);
  assert.equal(line('transport').quantity, 5);
  assert.equal(line('transport').unitPrice, 13.2);
  assert.equal(line('transport').amount, 66);
});

test('free and unavailable attractions do not add admission charges', async () => {
  const activities = [
    { _id: 'temple', name: 'Temple walk', category: 'sightseeing', cost: 0 },
    {
      _id: 'placeholder',
      name: 'Morning landmark walk',
      category: 'sightseeing',
      cost: 10,
    },
  ];
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: { days: [{ slots: [{ activity: 'temple' }, { activity: 'placeholder' }] }] },
    activityRecords: activities,
  });
  const line = lines.find((item) => item.category === 'activities');

  assert.equal(line.amount, 0);
  assert.equal(line.details.find((item) => item.label === 'Temple walk').status, 'free');
  assert.equal(line.details.find((item) => item.label === 'Morning landmark walk').status, 'unavailable');
  assert.ok(line.details.every((item) => item.amount === 0));
});

test('a 16-stop Manali placeholder itinerary does not invent activity ticket prices', async () => {
  const names = [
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
  ];
  const activityRecords = names.map((name, index) => ({
    _id: `placeholder-${index}`,
    name,
    category: 'sightseeing',
    cost: 10,
  }));
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: { days: [{ slots: activityRecords.map(({ _id }) => ({ activity: _id })) }] },
    activityRecords,
  });
  const converted = lines.map((line) => ({
    ...line,
    amount: convertAmount(line.amount, 'USD', 'INR'),
    range: Object.fromEntries(['low', 'typical', 'high'].map((key) => [
      key,
      convertAmount(line.range[key], 'USD', 'INR'),
    ])),
  }));
  const total = summarizeBudgetRange(converted, 2, 5, 10).typical.total;

  assert.equal(lines.find((line) => line.category === 'activities').amount, 0);
  assert.ok(total > 40000);
  assert.ok(total < 60000);
});

test('charges paid ticket prices per traveller and reports source, date and confidence', async () => {
  const priceDate = '2026-11-20T00:00:00.000Z';
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: { days: [{ slots: [{ activity: 'museum' }] }] },
    activityRecords: [{
      _id: 'museum',
      name: 'Paid museum',
      category: 'museum',
      cost: 0,
      pricing: {
        status: 'priced',
        amount: 12,
        currency: 'USD',
        unit: 'per_ticket',
        source: 'Museum price list',
        priceDate,
        confidence: 'medium',
      },
    }],
  });
  const line = lines.find((item) => item.category === 'activities');
  const [detail] = line.details;

  assert.equal(line.amount, 24);
  assert.equal(detail.quantity, 2);
  assert.equal(detail.unitPrice, 12);
  assert.equal(detail.source, 'Museum price list');
  assert.equal(detail.priceDate, priceDate);
  assert.equal(detail.confidence, 'medium');
  assert.equal(detail.isEstimate, true);
});

test('deduplicates repeated activity IDs and package charges', async () => {
  const activities = [
    {
      _id: 'tour-one',
      name: 'Valley tour',
      category: 'tour',
      cost: 40,
      pricing: { status: 'priced', amount: 40, unit: 'per_group', packageKey: 'valley-day', source: 'Operator list' },
    },
    {
      _id: 'tour-two',
      name: 'Valley package stops',
      category: 'tour',
      cost: 40,
      pricing: { status: 'priced', amount: 40, unit: 'per_group', packageKey: 'valley-day', source: 'Operator list' },
    },
  ];
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: {
      days: [
        { slots: [{ activity: 'tour-one' }, { activity: 'tour-one' }] },
        { slots: [{ activity: 'tour-two' }] },
      ],
    },
    activityRecords: activities,
  });
  const line = lines.find((item) => item.category === 'activities');

  assert.equal(line.amount, 40);
  assert.equal(line.details.filter((item) => item.status === 'priced').length, 1);
  assert.equal(line.details.filter((item) => item.status === 'included').length, 1);
  assert.equal(line.label.match(/3 planned activities/), null);
});

test('supports per-person, group, room, vehicle, ticket and day activity units', () => {
  assert.equal(getQuantity('per_person', 2, 5, 1), 2);
  assert.equal(getQuantity('per_group', 2, 5, 1), 1);
  assert.equal(getQuantity('per_group', 5, 5, 3, { groupSize: 3 }), 2);
  assert.equal(getQuantity('per_room', 2, 5, 1), 1);
  assert.equal(getQuantity('per_vehicle', 5, 5, 3), 2);
  assert.equal(getQuantity('per_ticket', 2, 5, 1), 2);
  assert.equal(getQuantity('per_day', 2, 5, 1), 5);
});

test('activity and budget schemas accept explicit pricing units and persisted range breakdowns', async () => {
  const destinationId = new mongoose.Types.ObjectId();
  const activity = new Activity({
    destination: destinationId,
    name: 'Shared taxi tour',
    category: 'tour',
    durationHours: 3,
    cost: 0,
    pricing: {
      status: 'priced',
      amount: 40,
      currency: 'INR',
      unit: 'per_vehicle',
      vehicleCapacity: 4,
      source: 'Operator rate card',
      priceDate: new Date('2026-11-20'),
      confidence: 'medium',
    },
  });
  assert.equal(activity.validateSync(), undefined);

  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: emptyItinerary,
    activityRecords: [],
  });
  const scenarios = ['budget', 'mid', 'luxury'].map((mode) => ({
    mode,
    ...summarizeBudgetRange(lines, manaliTrip.travelers, manaliTrip.days),
  }));
  const budget = new Budget({
    trip: new mongoose.Types.ObjectId(),
    user: new mongoose.Types.ObjectId(),
    currency: 'USD',
    mode: 'mid',
    lines,
    scenarios,
  });
  budget.recalculate(manaliTrip.travelers, manaliTrip.days);

  assert.equal(budget.validateSync(), undefined);
  assert.equal(budget.total, scenarios[1].typical.total);
  assert.equal(budget.perPerson, scenarios[1].typical.perPerson);
});

test('does not charge meals or shopping twice as planned activity fees', async () => {
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: {
      days: [{ slots: [{ activity: 'meal' }, { activity: 'market' }] }],
    },
    activityRecords: [
      { _id: 'meal', name: 'Local lunch', category: 'food', cost: 15 },
      { _id: 'market', name: 'Craft market', category: 'shopping', cost: 20 },
    ],
  });

  assert.equal(lines.find((item) => item.category === 'activities').amount, 0);
  assert.equal(lines.find((item) => item.category === 'food').amount, 154);
});

test('calculates contingency once after the subtotal without capping the estimate to a ceiling', async () => {
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: emptyItinerary,
    activityRecords: [],
  });
  const summary = summarizeBudgetRange(lines, manaliTrip.travelers, manaliTrip.days, 10);
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);

  assert.equal(summary.typical.subtotal, subtotal);
  assert.equal(summary.typical.contingency, 50.05);
  assert.equal(summary.typical.total, 551);
  assert.equal(summary.typical.perPerson, 276);
  assert.equal(summary.typical.perDay, 110);
  assert.ok(summary.typical.total > 400);
});

test('Budget, Mid-range and Premium produce distinct estimates and Low/Typical/High ranges', async () => {
  const scenarios = await estimateBudgetScenarios({
    trip: manaliTrip,
    destination: manali,
    itinerary: emptyItinerary,
    activityRecords: [],
    budgetLevel: 'mid',
  });
  const budgetTotals = summarizeBudgetRange(scenarios.linesByMode.budget, 2, 5);
  const premiumTotals = summarizeBudgetRange(scenarios.linesByMode.luxury, 2, 5);

  assert.equal(scenarios.selectedMode, 'mid');
  assert.ok(budgetTotals.typical.total < premiumTotals.typical.total);
  assert.ok(budgetTotals.low.total < budgetTotals.typical.total);
  assert.ok(budgetTotals.typical.total < budgetTotals.high.total);
});

test('keeps entered prices when re-estimating and keeps manual costs exact across ranges', async () => {
  const lines = await estimateBudget({
    trip: manaliTrip,
    destination: manali,
    itinerary: emptyItinerary,
    existingLines: [{ category: 'accommodation', amount: 100, source: 'manual', label: 'Booked room' }],
    activityRecords: [],
  });
  const accommodation = lines.find((item) => item.category === 'accommodation');

  assert.equal(accommodation.amount, 100);
  assert.equal(accommodation.source, 'manual');
  assert.deepEqual(accommodation.range, { low: 100, typical: 100, high: 100 });
  assert.equal(accommodation.details[0].source, 'Entered by traveler');
});

test('local trips exclude accommodation and flights without locking the estimator to Budget mode', async () => {
  const lines = await estimateBudget({
    trip: { ...manaliTrip, budgetLevel: 'luxury' },
    destination: manali,
    itinerary: emptyItinerary,
    homeCity: 'Manali',
    activityRecords: [],
  });

  assert.equal(lines.find((item) => item.category === 'accommodation').amount, 0);
  assert.equal(lines.find((item) => item.category === 'flights').amount, 0);
  assert.equal(lines.find((item) => item.category === 'food').amount, 550);
});

test('unverified legacy prices are explicitly treated as estimates', () => {
  const price = activityPrice({ name: 'Legacy paid activity', category: 'tour', cost: 10 });

  assert.equal(price.amount, 10);
  assert.equal(price.unit, 'per_person');
  assert.equal(price.confidence, 'low');
  assert.equal(price.isEstimate, true);
  assert.match(price.source, /Legacy activity catalogue/);
});

test('budget insights report a ceiling overage without changing the total', () => {
  const tips = budgetInsights({
    budget: {
      limit: 100,
      total: 200,
      currency: 'INR',
      lines: [{ category: 'flights', amount: 0 }],
      contingencyPct: 10,
      mode: 'mid',
    },
    trip: { budgetLevel: 'mid', days: 2, travelers: 1 },
    destination: manali,
  });

  assert.ok(tips.some((tip) => tip.includes('over your limit')));
  assert.ok(tips.some((tip) => tip.includes('Flights are not included yet')));
});
