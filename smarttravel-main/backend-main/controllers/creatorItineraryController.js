const mongoose = require('mongoose')
const CreatorItinerary = require('../models/CreatorItinerary')
const Destination = require('../models/Destination')
const { asyncHandler, ApiError } = require('../middleware/errorHandler')
const { sanitizeInput } = require('../services/creatorItineraryService')

const ensureDestinationExists = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Choose a valid destination')
  if (!await Destination.exists({ _id: id })) throw new ApiError(404, 'Destination not found')
}

const populateCreatorRoute = (query) => query
  .populate('destination', 'name slug country coordinates dailyCost currency image')
  .populate('creator', 'name avatarColor')

const serializeItinerary = (itinerary, userId) => {
  const document = typeof itinerary.toObject === 'function' ? itinerary.toObject() : itinerary
  const { likes = [], savedBy = [], ...publicItinerary } = document
  const hasUser = Boolean(userId)
  const userIdString = hasUser ? String(userId) : ''

  return {
    ...publicItinerary,
    likeCount: likes.length,
    saveCount: savedBy.length,
    liked: hasUser && likes.some((id) => String(id) === userIdString),
    saved: hasUser && savedBy.some((id) => String(id) === userIdString),
  }
}

const listPublished = asyncHandler(async (req, res) => {
  const creatorId = req.query.creator
  if (creatorId && !mongoose.isValidObjectId(creatorId)) {
    throw new ApiError(400, 'Choose a valid creator')
  }
  if (req.query.saved !== undefined && !['true', 'false'].includes(req.query.saved)) {
    throw new ApiError(400, 'Saved routes filter must be true or false')
  }
  const savedOnly = req.query.saved === 'true'
  if (savedOnly && !req.user) throw new ApiError(401, 'Sign in to see saved routes')

  const conditions = []
  if (savedOnly) conditions.push({ status: 'published', savedBy: req.user._id })
  if (creatorId) {
    conditions.push({
      creator: creatorId,
      ...(req.user && String(req.user._id) === String(creatorId)
        ? {}
        : { status: 'published' }),
    })
  }
  if (!savedOnly && !creatorId) {
    conditions.push(req.user
      ? { $or: [{ status: 'published' }, { status: 'draft', creator: req.user._id }] }
      : { status: 'published' })
  }
  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions }
  const itineraries = await populateCreatorRoute(
    CreatorItinerary.find(filter)
      .sort({ publishedAt: -1 })
      .limit(40)
  ).lean()

  res.json({ itineraries: itineraries.map((itinerary) => serializeItinerary(itinerary, req.user?._id)) })
})

const getById = asyncHandler(async (req, res) => {
  const itinerary = await populateCreatorRoute(CreatorItinerary.findById(req.params.id)).lean()
  const isOwner = itinerary && req.user
    && String(itinerary.creator?._id || itinerary.creator) === String(req.user._id)

  if (!itinerary || (itinerary.status !== 'published' && !isOwner)) {
    throw new ApiError(404, 'Creator route not found')
  }

  res.json({ itinerary: serializeItinerary(itinerary, req.user?._id) })
})

const create = asyncHandler(async (req, res) => {
  const input = sanitizeInput(req.body)
  await ensureDestinationExists(input.destination)
  const itinerary = await CreatorItinerary.create({
    ...input,
    creator: req.user._id,
  })
  await itinerary.populate([
    { path: 'destination', select: 'name slug country coordinates dailyCost currency image' },
    { path: 'creator', select: 'name avatarColor' },
  ])
  res.status(201).json({ itinerary: serializeItinerary(itinerary, req.user?._id) })
})

const update = asyncHandler(async (req, res) => {
  const itinerary = await CreatorItinerary.findOne({
    _id: req.params.id,
    creator: req.user._id,
  })
  if (!itinerary) throw new ApiError(404, 'Creator route not found')

  const input = sanitizeInput(req.body)
  if (input.destination !== undefined) await ensureDestinationExists(input.destination)
  itinerary.set(input)
  await itinerary.save()
  await itinerary.populate([
    { path: 'destination', select: 'name slug country coordinates dailyCost currency image' },
    { path: 'creator', select: 'name avatarColor' },
  ])
  res.json({ itinerary: serializeItinerary(itinerary, req.user?._id) })
})

const toggleInteraction = (field, responseField) => asyncHandler(async (req, res) => {
  const route = await CreatorItinerary.findOne({
    _id: req.params.id,
    status: 'published',
  }).select(field)
  if (!route) throw new ApiError(404, 'Creator route not found')

  const userId = req.user._id
  const alreadySet = route[field].some((id) => String(id) === String(userId))
  const membershipFilter = alreadySet ? userId : { $ne: userId }
  const updated = await CreatorItinerary.findOneAndUpdate(
    { _id: route._id, status: 'published', [field]: membershipFilter },
    alreadySet ? { $pull: { [field]: userId } } : { $addToSet: { [field]: userId } },
    { new: true }
  ).select(field).lean()

  const latest = updated || await CreatorItinerary.findById(route._id).select(field).lean()
  const values = latest?.[field] || []
  res.json({
    [responseField]: values.some((id) => String(id) === String(userId)),
    [responseField === 'liked' ? 'likeCount' : 'saveCount']: values.length,
  })
})

const toggleLike = toggleInteraction('likes', 'liked')
const toggleSave = toggleInteraction('savedBy', 'saved')

module.exports = { listPublished, getById, create, update, toggleLike, toggleSave, serializeItinerary }
