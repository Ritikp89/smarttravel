const mongoose = require('mongoose');
const priceRangeSchema = new mongoose.Schema(
  {
    low: { type: Number, min: 0 },
    typical: { type: Number, min: 0 },
    high: { type: Number, min: 0 },
  },
  { _id: false }
);

const priceDetailSchema = new mongoose.Schema(
  {
    label: String,
    amount: { type: Number, min: 0, default: 0 },
    range: { type: priceRangeSchema, default: undefined },
    quantity: { type: Number, min: 0, default: 0 },
    unit: String,
    unitLabel: String,
    unitPrice: { type: Number, min: 0 },
    priceCurrency: { type: String, uppercase: true },
    source: String,
    priceDate: { type: Date, default: null },
    confidence: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
    isEstimate: { type: Boolean, default: true },
    status: { type: String, enum: ['priced', 'free', 'unavailable', 'included', 'estimated', 'manual'] },
  },
  { _id: false }
);

const rangeTotalSchema = new mongoose.Schema(
  {
    subtotal: { type: Number, min: 0 },
    contingency: { type: Number, min: 0 },
    total: { type: Number, min: 0 },
    perPerson: { type: Number, min: 0 },
    perDay: { type: Number, min: 0 },
  },
  { _id: false }
);

const scenarioSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: ['budget', 'mid', 'luxury'], required: true },
    low: { type: rangeTotalSchema, required: true },
    typical: { type: rangeTotalSchema, required: true },
    high: { type: rangeTotalSchema, required: true },
  },
  { _id: false }
);

const lineSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ['accommodation', 'food', 'activities', 'transport', 'flights', 'misc'],
      required: true,
    },
    label: String,
    amount: { type: Number, required: true, min: 0 },
     range: { type: priceRangeSchema, default: undefined },
    unit: String,
    unitLabel: String,
    quantity: { type: Number, min: 0 },
    unitPrice: { type: Number, min: 0 },
    priceCurrency: { type: String, uppercase: true },
    priceSource: String,
    priceDate: { type: Date, default: null },
    confidence: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
    isEstimate: { type: Boolean, default: true },
    details: { type: [priceDetailSchema], default: [] },
    // whether we calculated this or the user typed it in
    source: { type: String, enum: ['estimated', 'manual', 'fixed'], default: 'estimated' },
  },
  { _id: true }
);

const budgetSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    currency: { type: String, default: 'INR' },
    lines: [lineSchema],
    total: { type: Number, default: 0 },
    perPerson: { type: Number, default: 0 },
    perDay: { type: Number, default: 0 },
    mode: { type: String, enum: ['budget', 'mid', 'luxury'], default: undefined },
    scenarios: { type: [scenarioSchema], default: [] },
    // optional ceiling the traveller sets for themselves
    limit: { type: Number, min: 0 },
    contingencyPct: { type: Number, min: 0, max: 100, default: 10 },
    estimatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

budgetSchema.methods.recalculate = function (travelers = 1, days = 1) {
  const subtotal = this.lines.reduce((sum, l) => sum + (l.amount || 0), 0);
  const contingency = subtotal * (this.contingencyPct / 100);
  this.total = Math.round(subtotal + contingency);
  this.perPerson = Math.round(this.total / Math.max(1, travelers));
  this.perDay = Math.round(this.total / Math.max(1, days));
  return this;
};

module.exports = mongoose.model('Budget', budgetSchema);
