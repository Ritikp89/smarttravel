const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Budget = require('../models/Budget');
const { normalizeCurrency, convertAmount } = require('../services/currencyService');
const { asyncHandler, ApiError } = require('../middleware/errorHandler');

const signToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const sendAuth = (res, user, status = 200) => {
  res.status(status).json({ token: signToken(user._id), user: user.toSafeObject() });
};

const sanitizeProfileUpdates = (body) => {
  const updates = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 60) {
      throw new ApiError(400, 'Name must be between 1 and 60 characters');
    }
    updates.name = body.name.trim();
  }

  if (body.bio !== undefined) {
    if (typeof body.bio !== 'string' || body.bio.trim().length > 240) {
      throw new ApiError(400, 'Biography must be 240 characters or fewer');
    }
    updates.bio = body.bio.trim();
  }

  ['avatarUrl', 'coverImageUrl'].forEach((field) => {
    if (body[field] === undefined) return;
    if (typeof body[field] !== 'string' || body[field].trim().length > 2048) {
      throw new ApiError(400, 'Profile image URLs must be valid HTTPS URLs');
    }

    const value = body[field].trim();
    if (!value) {
      updates[field] = '';
      return;
    }

    let url;
    try {
      url = new URL(value);
    } catch {
      throw new ApiError(400, 'Profile image URLs must be valid HTTPS URLs');
    }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
      throw new ApiError(400, 'Profile image URLs must be valid HTTPS URLs');
    }
    updates[field] = value;
  });

  return updates;
};

// POST /api/auth/register
const register = asyncHandler(async (req, res) => {
  const { name, email, password, preferences } = req.body;

  if (!name || !email || !password) {
    throw new ApiError(400, 'Name, email and password are all required');
  }

  const user = await User.create({ name, email, password, preferences });
  sendAuth(res, user, 201);
});

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new ApiError(400, 'Email and password are required');

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user || !(await user.matchPassword(password))) {
    throw new ApiError(401, "Email or password didn't match");
  }

  sendAuth(res, user);
});

// GET /api/auth/me
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('savedDestinations', 'name country slug image tagline');
  res.json({ user: user.toSafeObject() });
});

// PUT /api/auth/me
const updateMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const { preferences, password, currentPassword } = req.body;

  Object.assign(user, sanitizeProfileUpdates(req.body));
  if (preferences) {
    const previousCurrency = user.preferences?.currency || 'INR';
    user.preferences = { ...user.preferences.toObject(), ...preferences };
    const selectedCurrency = user.preferences.currency || 'INR';
    if (selectedCurrency !== previousCurrency) {
      const budgets = await Budget.find({ user: user._id });
      for (const budget of budgets) {
        const fromCurrency = normalizeCurrency(budget.currency);
        const toCurrency = normalizeCurrency(selectedCurrency);
        budget.lines.forEach((line) => {
          line.amount = convertAmount(line.amount, fromCurrency, toCurrency);
          if (line.unitPrice != null) line.unitPrice = convertAmount(line.unitPrice, fromCurrency, toCurrency);
          line.priceCurrency = toCurrency;
          if (line.range) {
            ['low', 'typical', 'high'].forEach((key) => {
              line.range[key] = convertAmount(line.range[key], fromCurrency, toCurrency);
            });
          }
          (line.details || []).forEach((detail) => {
            detail.amount = convertAmount(detail.amount, fromCurrency, toCurrency);
            if (detail.unitPrice != null) detail.unitPrice = convertAmount(detail.unitPrice, fromCurrency, toCurrency);
            detail.priceCurrency = toCurrency;
            if (detail.range) {
              ['low', 'typical', 'high'].forEach((key) => {
                detail.range[key] = convertAmount(detail.range[key], fromCurrency, toCurrency);
              });
            }
          });
        });
        (budget.scenarios || []).forEach((scenario) => {
          ['low', 'typical', 'high'].forEach((range) => {
            if (!scenario[range]) return;
            ['subtotal', 'contingency', 'total', 'perPerson', 'perDay'].forEach((key) => {
              scenario[range][key] = convertAmount(scenario[range][key], fromCurrency, toCurrency);
            });
          });
        });
        if (budget.limit != null) {
          budget.limit = convertAmount(budget.limit, fromCurrency, toCurrency);
        }
        budget.total = convertAmount(budget.total, fromCurrency, toCurrency);
        budget.perPerson = convertAmount(budget.perPerson, fromCurrency, toCurrency);
        budget.perDay = convertAmount(budget.perDay, fromCurrency, toCurrency);
        budget.currency = toCurrency;
      }
      await Promise.all(budgets.map((budget) => budget.save()));
    }
  }

  if (password) {
    if (!currentPassword) throw new ApiError(400, 'Enter your current password to set a new one');
    const withPassword = await User.findById(req.user._id).select('+password');
    if (!(await withPassword.matchPassword(currentPassword))) {
      throw new ApiError(401, 'Current password is wrong');
    }
    user.password = password;
  }

  await user.save();
  await user.populate('savedDestinations', 'name country slug image tagline');
  res.json({ user: user.toSafeObject() });
});

// POST /api/auth/saved/:destinationId  (toggle)
const toggleSaved = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const id = req.params.destinationId;
  const idx = user.savedDestinations.findIndex((d) => String(d) === id);

  if (idx >= 0) user.savedDestinations.splice(idx, 1);
  else user.savedDestinations.push(id);

  await user.save();
  res.json({ saved: idx < 0, savedDestinations: user.savedDestinations });
});

module.exports = { register, login, getMe, updateMe, toggleSaved, sanitizeProfileUpdates };
