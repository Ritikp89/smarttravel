const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeCityKey,
  tripsOverlap,
  sharedInterests,
  isEligibleSoloTrip,
  tripPairKey,
  BUDDY_PRIVACY_DEFAULTS,
  normalizeBuddyPrivacy,
  projectBuddyProfile,
} = require('../services/soloTravelerMatchingService');

test('city matching ignores letter case and surrounding whitespace', () => {
  assert.equal(
    normalizeCityKey({ name: ' Paris ', country: 'FRANCE ' }),
    normalizeCityKey({ name: 'paris', country: 'france' })
  );
  assert.notEqual(
    normalizeCityKey({ name: 'Paris', country: 'France' }),
    normalizeCityKey({ name: 'Paris', country: 'Texas' })
  );
});

test('date ranges match when they overlap on a boundary day', () => {
  assert.equal(
    tripsOverlap(
      { startDate: '2027-05-01', endDate: '2027-05-10' },
      { startDate: '2027-05-10', endDate: '2027-05-14' }
    ),
    true
  );
  assert.equal(
    tripsOverlap(
      { startDate: '2027-05-01', endDate: '2027-05-09' },
      { startDate: '2027-05-10', endDate: '2027-05-14' }
    ),
    false
  );
});

test('shared interests are unique and limited to interests held by both travelers', () => {
  assert.deepEqual(sharedInterests(['food', 'food', 'culture'], ['food', 'nature']), ['food']);
});

test('only future, active, one-traveler opted-in trips are matchable', () => {
  const trip = {
    travelers: 1,
    members: [],
    matchingEnabled: true,
    status: 'planning',
    endDate: '2027-05-10',
  };
  const today = new Date('2027-05-01T00:00:00Z');

  assert.equal(isEligibleSoloTrip(trip, today), true);
  assert.equal(isEligibleSoloTrip({ ...trip, travelers: 2 }, today), false);
  assert.equal(isEligibleSoloTrip({ ...trip, members: ['member'] }, today), false);
  assert.equal(isEligibleSoloTrip({ ...trip, matchingEnabled: false }, today), false);
  assert.equal(isEligibleSoloTrip({ ...trip, status: 'cancelled' }, today), false);
  assert.equal(isEligibleSoloTrip({ ...trip, endDate: '2027-04-30' }, today), false);
});

test('trip-pair keys do not depend on request direction', () => {
  assert.equal(tripPairKey('trip-a', 'trip-b'), tripPairKey('trip-b', 'trip-a'));
});

test('buddy privacy defaults preserve existing safe fields and hide new preferences', () => {
  assert.deepEqual(normalizeBuddyPrivacy({}), BUDDY_PRIVACY_DEFAULTS);
  assert.equal(normalizeBuddyPrivacy({ travelBuddyPrivacy: { showDates: false } }).showDates, false);
  assert.equal(normalizeBuddyPrivacy({ travelBuddyPrivacy: { showBudget: true } }).showBudget, true);
});

test('buddy profile projection omits every private field and never includes account identifiers', () => {
  const profile = projectBuddyProfile({
    name: 'Taylor Example',
    email: 'private@example.test',
    avatarColor: '#123456',
    identityVerification: { ageBand: '25-34' },
    travelBuddyPrivacy: {
      showFirstName: false,
      showAgeBand: false,
      showDestination: false,
      showDates: false,
      showInterests: false,
      showBudget: false,
      showTravelStyle: false,
    },
  }, {
    destination: { name: 'Kyoto', country: 'Japan' },
    startDate: '2027-05-01',
    endDate: '2027-05-10',
    budgetLevel: 'luxury',
    pace: 'packed',
  }, ['culture', 'food']);

  assert.equal(profile.firstName, null);
  assert.equal(profile.ageBand, null);
  assert.equal(profile.city, null);
  assert.equal(profile.country, null);
  assert.equal(profile.startDate, null);
  assert.equal(profile.endDate, null);
  assert.deepEqual(profile.sharedInterests, []);
  assert.equal(profile.budgetLevel, null);
  assert.equal(profile.travelPace, null);
  assert.equal('email' in profile, false);
});

test('buddy profile projection includes budget and travel style only when enabled', () => {
  const profile = projectBuddyProfile({
    name: 'Jordan Lee',
    identityVerification: { ageBand: '35-44' },
    travelBuddyPrivacy: { showBudget: true, showTravelStyle: true },
  }, {
    destination: { name: 'Lisbon', country: 'Portugal' },
    startDate: '2027-06-01',
    endDate: '2027-06-07',
    budgetLevel: 'mid',
    pace: 'relaxed',
  }, ['food']);

  assert.equal(profile.firstName, 'Jordan');
  assert.equal(profile.city, 'Lisbon');
  assert.deepEqual(profile.sharedInterests, ['food']);
  assert.equal(profile.budgetLevel, 'mid');
  assert.equal(profile.travelPace, 'relaxed');
});
