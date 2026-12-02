const mongoose = require('mongoose');

const CATEGORIES = [
  'sightseeing',
  'museum',
  'food',
  'outdoors',
  'adventure',
  'beach',
  'nightlife',
  'shopping',
  'wellness',
  'tour',
];
const priceSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['priced', 'free', 'unavailable'] },
    amount: { type: Number, min: 0 },
    currency: { type: String, uppercase: true, trim: true, default: 'USD' },
    unit: {
      type: String,
      enum: ['per_person', 'per_group', 'per_room', 'per_vehicle', 'per_ticket', 'per_day'],
      default: 'per_person',
    },
    groupSize: { type: Number, min: 1 },
    vehicleCapacity: { type: Number, min: 1 },
    packageKey: { type: String, trim: true },
    source: { type: String, trim: true },
    sourceUrl: { type: String, trim: true },
    priceDate: { type: Date, default: null },
    confidence: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);


const activitySchema = new mongoose.Schema(
  {
    destination: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', required: true, index: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: CATEGORIES, required: true },
    description: String,
    // which user interests this activity satisfies - matches User.preferences.interests
    interests: { type: [String], default: [] },
    durationHours: { type: Number, required: true, min: 0.5, max: 12 },
    cost: { type: Number, required: true, min: 0 }, // per person, USD
     pricing: { type: priceSchema, default: undefined },
    packageKey: { type: String, trim: true },
    coordinates: {
      lat: Number,
      lng: Number,
    },
    preferredTime: {
      type: String,
      enum: ['morning', 'afternoon', 'evening', 'any'],
      default: 'any',
    },
    indoor: { type: Boolean, default: false },
    rating: { type: Number, min: 0, max: 5, default: 4.3 },
    neighborhood: String,
    bookingRequired: { type: Boolean, default: false },
  },
  { timestamps: true }
);

activitySchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model('Activity', activitySchema);
