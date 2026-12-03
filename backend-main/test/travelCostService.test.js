const test = require('node:test');
const assert = require('node:assert/strict');
const { estimateEconomyReturnFare, isSameCity } = require('../services/travelCostService');

test('matches cities without case, punctuation, accents, or common aliases', () => {
  assert.equal(isSameCity('Montréal', 'montreal'), true);
  assert.equal(isSameCity('San-José', 'san jose'), true);
  assert.equal(isSameCity('New Delhi', 'Delhi'), true);
  assert.equal(isSameCity('', ''), false);
});

test('estimates domestic return economy travel at a lower rate than international travel', () => {
  const domesticFare = estimateEconomyReturnFare({
    distanceKm: 1000,
    originCountry: 'India',
    destinationCountry: 'India',
  });
  const internationalFare = estimateEconomyReturnFare({
    distanceKm: 1000,
    originCountry: 'India',
    destinationCountry: 'Japan',
  });

  assert.equal(domesticFare, 80);
  assert.equal(internationalFare, 155);
});

test('does not estimate short routes or routes without both countries', () => {
  assert.equal(estimateEconomyReturnFare({
    distanceKm: 300,
    originCountry: 'India',
    destinationCountry: 'India',
  }), null);
  assert.equal(estimateEconomyReturnFare({
    distanceKm: 1000,
    originCountry: 'India',
    destinationCountry: '',
  }), null);
});
