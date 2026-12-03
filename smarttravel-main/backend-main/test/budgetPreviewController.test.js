const test = require('node:test');
const assert = require('node:assert/strict');
const Destination = require('../models/Destination');
const { preview } = require('../controllers/budgetController');

const request = (body) => ({
  body,
  user: {
    preferences: {
      currency: 'USD',
      homeCity: '',
      homeCountry: 'India',
    },
  },
});

const runPreview = (req) => new Promise((resolve, reject) => {
  preview(req, { json: resolve }, reject);
});

test('budget preview returns mode scenarios and a transparent 2-traveller, 5-day breakdown', async () => {
  const originalFindById = Destination.findById;
  Destination.findById = async () => ({
    name: 'Manali',
    slug: 'manali',
    country: 'India',
    dailyCost: { budget: 25, mid: 55, luxury: 220 },
    coordinates: { lat: 32.2396, lng: 77.1887 },
  });

  try {
    const result = await runPreview(request({
      destination: '64b000000000000000000001',
      startDate: '2026-12-23',
      endDate: '2026-12-27',
      travelers: 2,
      originCity: 'New Delhi',
      budgetLevel: 'mid',
      currency: 'USD',
    }));

    assert.equal(result.mode, 'mid');
    assert.equal(result.days, 5);
    assert.equal(result.travelers, 2);
    assert.deepEqual(result.scenarios.map(({ mode }) => mode), ['budget', 'mid', 'luxury']);
    assert.equal(result.linesByMode.mid.find(({ category }) => category === 'accommodation').amount, 198);
    assert.equal(result.linesByMode.mid.find(({ category }) => category === 'food').amount, 154);
    assert.equal(result.linesByMode.mid.find(({ category }) => category === 'transport').amount, 66);
    assert.equal(result.linesByMode.mid.find(({ category }) => category === 'activities').amount, 0);
    assert.ok(result.scenarios.find(({ mode }) => mode === 'mid').typical.perPerson > 0);
  } finally {
    Destination.findById = originalFindById;
  }
});

test('budget preview rejects invalid dates without looking up a destination', async () => {
  const originalFindById = Destination.findById;
  Destination.findById = async () => {
    throw new Error('Destination lookup should not run');
  };

  try {
    await assert.rejects(
      runPreview(request({
        destination: '64b000000000000000000001',
        startDate: '2026-02-30',
        endDate: '2026-03-02',
        travelers: 2,
      })),
      { message: 'Enter valid trip dates with the return date on or after departure' }
    );
  } finally {
    Destination.findById = originalFindById;
  }
});
