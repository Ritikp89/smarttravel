const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeRegex, searchTerms } = require('../services/searchService');
const { parseSearchFilters } = require('../controllers/searchController');

test('search terms preserve input and translate common Hindi place names', () => {
  assert.deepEqual(searchTerms('पेरिस में घूमने की जगह'), [
    'पेरिस में घूमने की जगह',
    'पेरिस',
    'Paris',
  ]);
});

test('search terms omit empty and short variants', () => {
  assert.deepEqual(searchTerms('  a '), []);
});

test('query text is escaped before it becomes a regular expression', () => {
  const expression = new RegExp(escapeRegex('a.*(b)'), 'i');
  assert.equal(expression.test('a.*(b)'), true);
  assert.equal(expression.test('anything'), false);
});

test('search filters default to mid-range, five days, and no budget or travel type', () => {
  assert.deepEqual(parseSearchFilters({}), {
    budgetLevel: 'mid',
    durationDays: 5,
    maxBudget: null,
    travelType: '',
  });
});

test('search filters accept a budget style, trip length, total cap, and catalog tag', () => {
  assert.deepEqual(parseSearchFilters({
    budgetLevel: 'budget',
    durationDays: '7',
    maxBudget: '1400',
    travelType: 'mountains',
  }), {
    budgetLevel: 'budget',
    durationDays: 7,
    maxBudget: 1400,
    travelType: 'mountains',
  });
});

test('search filters reject invalid budgets, trip lengths, and budget styles', () => {
  assert.throws(() => parseSearchFilters({ budgetLevel: 'unlimited' }), { statusCode: 400 });
  assert.throws(() => parseSearchFilters({ durationDays: '0' }), { statusCode: 400 });
  assert.throws(() => parseSearchFilters({ maxBudget: '-10' }), { statusCode: 400 });
});
