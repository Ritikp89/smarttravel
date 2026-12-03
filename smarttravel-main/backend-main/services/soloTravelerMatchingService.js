const normalizeCityKey = (destination) =>
  `${(destination?.name || '').trim()}|${(destination?.country || '').trim()}`.toLowerCase();

const tripsOverlap = (first, second) =>
  new Date(first.startDate) <= new Date(second.endDate)
  && new Date(first.endDate) >= new Date(second.startDate);

const sharedInterests = (first, second) => {
  const secondInterests = new Set(second || []);
  return [...new Set(first || [])].filter((interest) => secondInterests.has(interest));
};

const isEligibleSoloTrip = (trip, today = new Date()) =>
  Number(trip?.travelers) === 1
  && !(trip.members || []).length
  && trip.matchingEnabled === true
  && ['planning', 'booked'].includes(trip.status)
  && new Date(trip.endDate) >= today;

const tripPairKey = (firstTripId, secondTripId) =>
  [String(firstTripId), String(secondTripId)].sort().join(':');

const BUDDY_PRIVACY_DEFAULTS = Object.freeze({
  showFirstName: true,
  showAgeBand: true,
  showDestination: true,
  showDates: true,
  showInterests: true,
  showBudget: false,
  showTravelStyle: false,
});

const normalizeBuddyPrivacy = (user) => {
  const saved = user?.travelBuddyPrivacy?.toObject?.()
    || user?.travelBuddyPrivacy
    || {};
  const privacy = { ...BUDDY_PRIVACY_DEFAULTS };
  for (const field of Object.keys(privacy)) {
    if (typeof saved[field] === 'boolean') privacy[field] = saved[field];
  }
  return privacy;
};

const projectBuddyProfile = (user, trip, interests = []) => {
  const visibility = normalizeBuddyPrivacy(user);
  const destination = trip?.destination;
  const name = user?.name?.trim().split(/\s+/)[0] || null;

  return {
    firstName: visibility.showFirstName ? name : null,
    avatarColor: user?.avatarColor || null,
    ageBand: visibility.showAgeBand ? user?.identityVerification?.ageBand || null : null,
    city: visibility.showDestination ? destination?.name || null : null,
    country: visibility.showDestination ? destination?.country || null : null,
    startDate: visibility.showDates ? trip?.startDate || null : null,
    endDate: visibility.showDates ? trip?.endDate || null : null,
    sharedInterests: visibility.showInterests ? [...new Set(interests || [])] : [],
    budgetLevel: visibility.showBudget ? trip?.budgetLevel || null : null,
    travelPace: visibility.showTravelStyle ? trip?.pace || null : null,
    visibility,
  };
};

module.exports = {
  normalizeCityKey,
  tripsOverlap,
  sharedInterests,
  isEligibleSoloTrip,
  tripPairKey,
  BUDDY_PRIVACY_DEFAULTS,
  normalizeBuddyPrivacy,
  projectBuddyProfile,
};
