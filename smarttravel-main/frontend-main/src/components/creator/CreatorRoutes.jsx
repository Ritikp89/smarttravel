import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Copy,
  ExternalLink,
  Heart,
  Map,
  MapPin,
  Plus,
  Route,
  Save,
  Search,
  Share2,
  Trash2,
} from 'lucide-react'
import { creatorItineraryApi, destinationApi } from '../../services/api'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { Empty, ErrorBox, PageHeader, Spinner } from '../ui'

const STOP_KINDS = ['restaurant', 'stay', 'activity', 'attraction']

const newStop = (dayNumber = 1) => ({
  name: '',
  kind: 'activity',
  address: '',
  description: '',
  bookingUrl: '',
  dayNumber,
})

const stopLocation = (stop, destination) => {
  const { lat, lng } = stop.coordinates || {}
  if (Number.isFinite(lat) && Number.isFinite(lng)) return `${lat},${lng}`
  return [stop.address, stop.name, destination?.name, destination?.country]
    .filter(Boolean)
    .join(', ')
}

const directionsUrl = (stops, destination) => {
  const places = stops.map((stop) => stopLocation(stop, destination)).filter(Boolean)
  if (!places.length) return ''
  if (places.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(places[0])}`
  }

  const params = new URLSearchParams({
    api: '1',
    origin: places[0],
    destination: places[places.length - 1],
    travelmode: 'walking',
  })
  if (places.length > 2) params.set('waypoints', places.slice(1, -1).join('|'))
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

const routeDuration = (itinerary) => Math.max(0, ...(itinerary.stops || []).map((stop) => stop.dayNumber || 1))

const routeDistanceKm = (stops) => {
  if (stops.length < 2 || stops.some((stop) => (
    !Number.isFinite(stop.coordinates?.lat) || !Number.isFinite(stop.coordinates?.lng)
  ))) return null

  const radians = (degrees) => (degrees * Math.PI) / 180
  return stops.slice(1).reduce((total, stop, index) => {
    const previous = stops[index].coordinates
    const current = stop.coordinates
    const latitudeDelta = radians(current.lat - previous.lat)
    const longitudeDelta = radians(current.lng - previous.lng)
    const a = Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(radians(previous.lat)) * Math.cos(radians(current.lat))
      * Math.sin(longitudeDelta / 2) ** 2
    const boundedA = Math.min(1, Math.max(0, a))
    return total + 6371 * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA))
  }, 0)
}

const estimateRouteBudgets = (itinerary) => {
  const days = routeDuration(itinerary)
  const costs = itinerary.destination?.dailyCost
  if (!days || !costs || !['budget', 'mid', 'luxury'].every((key) => Number.isFinite(costs[key]))) return null
  return {
    budget: costs.budget * days,
    mid: costs.mid * days,
    luxury: costs.luxury * days,
    currency: itinerary.destination.currency || 'USD',
  }
}

const formatRouteCost = (amount, currency) => {
  const currencyCode = /^[A-Z]{3}$/.test(currency || '') ? currency : 'USD'
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(amount)
}

function RouteMap({ stops, t }) {
  if (stops.length < 2 || stops.some((stop) => (
    !Number.isFinite(stop.coordinates?.lat) || !Number.isFinite(stop.coordinates?.lng)
  ))) return null

  const width = 720
  const height = 300
  const padding = 44
  const latitudes = stops.map((stop) => stop.coordinates.lat)
  const longitudes = stops.map((stop) => stop.coordinates.lng)
  const minLat = Math.min(...latitudes)
  const maxLat = Math.max(...latitudes)
  const minLng = Math.min(...longitudes)
  const maxLng = Math.max(...longitudes)
  const points = stops.map((stop) => ({
    x: padding + ((stop.coordinates.lng - minLng) / (maxLng - minLng || 1)) * (width - padding * 2),
    y: height - padding - ((stop.coordinates.lat - minLat) / (maxLat - minLat || 1)) * (height - padding * 2),
  }))

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-sand/60 px-5 py-4">
        <div>
          <h2 className="font-display text-xl font-semibold">{t('Route map')}</h2>
          <p className="mt-1 text-xs text-stone">{t('Stop locations connected in itinerary order; not a street-level route.')}</p>
        </div>
        <Map size={19} className="text-clay-700" aria-hidden="true" />
      </div>
      <div className="bg-[#f3ede3] p-3 sm:p-5">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full rounded-xl" role="img" aria-label={t('Route map showing stop locations in order')}>
          <defs>
            <pattern id="creator-map-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#d8cbbb" strokeWidth="1" opacity=".55" />
            </pattern>
          </defs>
          <rect width={width} height={height} rx="18" fill="#eee5d9" />
          <rect width={width} height={height} rx="18" fill="url(#creator-map-grid)" />
          <polyline
            points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none"
            stroke="#b65c3a"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="1 9"
          />
          {points.map(({ x, y }, index) => (
            <g key={`${stops[index]._id || stops[index].name}-${index}`}>
              <circle cx={x} cy={y} r="15" fill="#fffaf4" stroke="#b65c3a" strokeWidth="3" />
              <text x={x} y={y + 4} textAnchor="middle" fill="#713b28" fontSize="12" fontWeight="700">
                {index + 1}
              </text>
              <title>{stops[index].name}</title>
            </g>
          ))}
        </svg>
      </div>
    </section>
  )
}

function CreatorRouteActions({ itinerary, onUpdate }) {
  const { t } = useLanguage()
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const toggle = async (action) => {
    if (pending) return
    setPending(action)
    setMessage('')
    setError('')
    try {
      const result = action === 'like'
        ? await creatorItineraryApi.toggleLike(itinerary._id)
        : await creatorItineraryApi.toggleSave(itinerary._id)
      onUpdate(action === 'like'
        ? { liked: result.liked, likeCount: result.likeCount }
        : { saved: result.saved, saveCount: result.saveCount })
    } catch (err) {
      setError(err.message)
    } finally {
      setPending('')
    }
  }

  const share = async () => {
    setPending('share')
    setMessage('')
    setError('')
    const url = `${window.location.origin}/creator-routes/${itinerary._id}`
    try {
      if (navigator.share) {
        await navigator.share({ title: itinerary.title, url })
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setMessage(t('Route link copied'))
      } else {
        throw new Error(t('Sharing is not available in this browser'))
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message)
    } finally {
      setPending('')
    }
  }

  return (
    <div className="mt-auto pt-4">
      <div className="flex flex-wrap items-center gap-2 border-t border-sand/60 pt-3">
        <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" aria-label={`${t(itinerary.liked ? 'Unlike route' : 'Like route')} (${itinerary.likeCount || 0})`} aria-pressed={Boolean(itinerary.liked)} onClick={() => toggle('like')} disabled={Boolean(pending)}>
          <Heart size={14} fill={itinerary.liked ? 'currentColor' : 'none'} /> {itinerary.likeCount || 0}
        </button>
        <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" aria-label={`${t(itinerary.saved ? 'Unsave route' : 'Save route')} (${itinerary.saveCount || 0})`} aria-pressed={Boolean(itinerary.saved)} onClick={() => toggle('save')} disabled={Boolean(pending)}>
          <Bookmark size={14} fill={itinerary.saved ? 'currentColor' : 'none'} /> {itinerary.saveCount || 0}
        </button>
        <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={share} disabled={Boolean(pending)} aria-label={t('Share route')}>
          <Share2 size={14} /> {t('Share')}
        </button>
        <Link to={`/creator-routes/new?duplicate=${itinerary._id}`} className="btn-ghost ml-auto !px-2.5 !py-1.5 text-xs">
          <Copy size={14} /> {t('Customize')}
        </Link>
      </div>
      {message && <p className="mt-2 text-xs text-teal-800" role="status">{message}</p>}
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </div>
  )
}

export function CreatorRoutes() {
  const { isAuthed } = useAuth()
  const { t } = useLanguage()
  const reduceMotion = useReducedMotion()
  const [searchParams] = useSearchParams()
  const creatorId = searchParams.get('creator') || ''
  const [itineraries, setItineraries] = useState([])
  const [search, setSearch] = useState('')
  const [destinationFilter, setDestinationFilter] = useState('')
  const [sort, setSort] = useState('recent')
  const [savedOnly, setSavedOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadedFilter, setLoadedFilter] = useState('')
  const [error, setError] = useState('')
  const listKey = `${creatorId}:${savedOnly}`

  useEffect(() => {
    let active = true
    creatorItineraryApi.list({
      ...(creatorId ? { creator: creatorId } : {}),
      ...(savedOnly ? { saved: 'true' } : {}),
    })
      .then((data) => {
        if (active) {
          setItineraries(data.itineraries)
          setError('')
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) {
          setLoadedFilter(listKey)
          setLoading(false)
        }
      })
    return () => { active = false }
  }, [creatorId, listKey, savedOnly])

  const updateRoute = (id, patch) => setItineraries((current) => current.flatMap((itinerary) => {
    if (itinerary._id !== id) return [itinerary]
    if (savedOnly && patch.saved === false) return []
    return [{ ...itinerary, ...patch }]
  }))
  const publishedCount = itineraries.filter((itinerary) => itinerary.status === 'published').length
  const destinations = [...new Set(itineraries.map((itinerary) => itinerary.destination?.name).filter(Boolean))]
  const visibleItineraries = itineraries
      .filter((itinerary) => {
        const haystack = [
          itinerary.title,
          itinerary.description,
          itinerary.destination?.name,
          itinerary.destination?.country,
          itinerary.creator?.name,
          ...(itinerary.stops || []).map((stop) => stop.name),
        ].join(' ').toLowerCase()
        return haystack.includes(search.toLowerCase())
          && (!destinationFilter || itinerary.destination?.name === destinationFilter)
      })
      .sort((a, b) => sort === 'popular'
        ? (b.likeCount || 0) - (a.likeCount || 0)
        : new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt))
  const spotlightCreator = creatorId ? itineraries[0]?.creator : null
  const authorCount = new Set(itineraries
    .filter((itinerary) => itinerary.status === 'published')
    .map((itinerary) => itinerary.creator?._id)
    .filter(Boolean)).size

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader
        eyebrow={t('Travel from creators')}
        title={t('Creator-curated routes')}
        aside={isAuthed && (
          <Link to="/creator-routes/new" className="btn-primary">
            <Plus size={16} /> {t('Create a route')}
          </Link>
        )}
      >
        {t('Discover routes and stops selected by travel creators.')}
      </PageHeader>

      <section className="relative mb-8 overflow-hidden rounded-[1.75rem] border border-sand/70 bg-[#f2e8dc] px-5 py-7 sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border border-clay-700/15" />
        <div className="pointer-events-none absolute -right-1 top-0 h-48 w-48 rounded-full border border-clay-700/15" />
        <div className="relative grid gap-7 md:grid-cols-[1fr_auto] md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">{t('A community field guide')}</p>
            <h2 className="mt-3 font-display text-3xl font-semibold leading-tight text-ink sm:text-4xl">{t('Borrow the route. Make it your own.')}</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-soot">{t('Explore thoughtful day-by-day plans, follow the people who made them, and adapt a route for your own trip.')}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:min-w-64">
            <div className="rounded-2xl bg-white/70 p-4">
              <p className="font-display text-2xl font-semibold">{publishedCount}</p>
              <p className="mt-1 text-xs text-stone">{t('Routes loaded')}</p>
            </div>
            <div className="rounded-2xl bg-white/70 p-4">
              <p className="font-display text-2xl font-semibold">{authorCount}</p>
              <p className="mt-1 text-xs text-stone">{t('Creators shown')}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="note mb-6 text-sm">
        {t('Creators review and add each stop manually from their video or blog. Bookings use creator-provided links and happen on external sites.')}
      </div>

      <ErrorBox error={error} className="mb-6" />
      {loading || loadedFilter !== listKey ? (
        <Spinner label="Loading creator routes…" />
      ) : itineraries.length ? (
        <>
          {spotlightCreator && (
            <section className="card mb-6 flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <span className="grid h-14 w-14 place-items-center rounded-full text-lg font-semibold text-white" style={{ backgroundColor: spotlightCreator.avatarColor || '#9b5b42' }}>
                {spotlightCreator.name?.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <p className="eyebrow">{t('Creator profile')}</p>
                <h2 className="mt-1 text-lg font-semibold">{spotlightCreator.name || t('Travel creator')}</h2>
                <p className="text-sm text-stone">{publishedCount} {t('published routes')}</p>
              </div>
              <Link to="/creator-routes" className="btn-secondary ml-auto">{t('All creators')}</Link>
            </section>
          )}
          <section className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
            <label className="relative">
              <span className="sr-only">{t('Search routes')}</span>
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <input className="input pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('Search routes, places, creators')} />
            </label>
            <label>
              <span className="sr-only">{t('Filter by destination')}</span>
              <select className="input sm:min-w-44" value={destinationFilter} onChange={(event) => setDestinationFilter(event.target.value)}>
                <option value="">{t('All destinations')}</option>
                {destinations.map((destination) => <option key={destination} value={destination}>{destination}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">{t('Sort routes')}</span>
              <select className="input sm:min-w-40" value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="recent">{t('Recently added')}</option>
                <option value="popular">{t('Most liked')}</option>
              </select>
            </label>
            <button type="button" className={savedOnly ? 'btn-primary justify-center' : 'btn-secondary justify-center'} aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)}>
              <Bookmark size={15} fill={savedOnly ? 'currentColor' : 'none'} /> {savedOnly ? t('Showing saved') : t('Saved by you')}
            </button>
          </section>
          {visibleItineraries.length ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {visibleItineraries.map((itinerary) => {
                const budgets = estimateRouteBudgets(itinerary)
                const days = routeDuration(itinerary)
                const distance = routeDistanceKm(itinerary.stops)
                return (
                  <motion.article
                    key={itinerary._id}
                    className="card group flex flex-col overflow-hidden"
                    style={{ transformStyle: 'preserve-3d' }}
                    whileHover={reduceMotion ? undefined : { y: -4, rotateX: 1, rotateY: -1 }}
                    transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <Link to={`/creator-routes/${itinerary._id}`} className="block">
                      {itinerary.destination?.image ? (
                        <div className="relative h-40 overflow-hidden">
                          <img src={itinerary.destination.image} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                          <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-transparent to-transparent" />
                          <span className="absolute bottom-3 left-4 text-sm font-semibold text-white">{itinerary.destination?.name}, {itinerary.destination?.country}</span>
                        </div>
                      ) : (
                        <div className="relative grid h-36 place-items-center overflow-hidden bg-[#eee5d9]">
                          <div className="absolute h-44 w-44 rounded-full border border-clay-700/20" />
                          <div className="absolute h-28 w-28 rounded-full border border-clay-700/20" />
                          <Route size={30} className="text-clay-700" />
                          <span className="absolute bottom-3 left-4 text-sm font-semibold text-ink">{itinerary.destination?.name}, {itinerary.destination?.country}</span>
                        </div>
                      )}
                      <div className="px-5 pt-4">
                        <div className="flex items-start justify-between gap-3">
                          <span className="eyebrow">{t('Creator-picked itinerary')}</span>
                          {itinerary.status === 'draft' && <span className="rounded-full bg-butter/50 px-2 py-0.5 text-xs">{t('Draft')}</span>}
                        </div>
                        <h2 className="mt-2 font-display text-xl font-semibold text-ink group-hover:text-clay-700">{itinerary.title}</h2>
                        {itinerary.description && <p className="mt-2 line-clamp-2 text-sm leading-5 text-soot">{itinerary.description}</p>}
                      </div>
                    </Link>
                    <div className="px-5 pt-4">
                      <Link
                        to={itinerary.creator?._id ? `/creator-routes?creator=${itinerary.creator._id}` : '/creator-routes'}
                        className="inline-flex items-center gap-2 text-sm text-soot hover:text-clay-700"
                      >
                        <span className="grid h-7 w-7 place-items-center rounded-full text-xs font-semibold text-white" style={{ backgroundColor: itinerary.creator?.avatarColor || '#9b5b42' }}>
                          {itinerary.creator?.name?.slice(0, 1).toUpperCase() || 'T'}
                        </span>
                        {itinerary.creator?.name || t('Travel creator')}
                      </Link>
                      <div className="mt-4 grid grid-cols-3 gap-2 text-xs text-stone">
                        <span className="inline-flex items-center gap-1"><CalendarDays size={13} /> {days || '—'} {t('days')}</span>
                        <span className="inline-flex items-center gap-1"><MapPin size={13} /> {itinerary.stops.length} {t('stops')}</span>
                        <span className="inline-flex items-center gap-1" title={distance == null ? t('Distance unavailable') : t('Approx. straight-line distance')} aria-label={distance == null ? t('Distance unavailable') : `${t('Approx. straight-line distance')}: ${Math.round(distance)} km`}>
                          <Route size={13} /> {distance == null ? '—' : `${Math.round(distance)} km`}
                        </span>
                        <span className="col-span-3 inline-flex items-center gap-1 font-medium text-clay-800">
                          <span aria-hidden="true">≈</span>
                          {budgets ? `${formatRouteCost(budgets.mid, budgets.currency)} ${t('per person, destination baseline')}` : t('Budget estimate unavailable')}
                        </span>
                      </div>
                    </div>
                    <div className="px-5 pb-4">
                      {itinerary.status === 'published' ? (
                        <CreatorRouteActions itinerary={itinerary} onUpdate={(patch) => updateRoute(itinerary._id, patch)} />
                      ) : (
                        <Link to={`/creator-routes/${itinerary._id}/edit`} className="btn-secondary mt-4 w-full justify-center">
                          {t('Edit draft')}
                        </Link>
                      )}
                    </div>
                  </motion.article>
                )
              })}
            </div>
          ) : (
            <Empty
              title="No routes match these filters"
              illustration="🧭"
              action={<button type="button" className="btn-secondary" onClick={() => { setSearch(''); setDestinationFilter(''); setSavedOnly(false) }}>{t('Clear filters')}</button>}
            >
              {t('Try changing the search or destination filter.')}
            </Empty>
          )}
        </>
      ) : (
        <Empty
          title={savedOnly ? 'No saved routes yet' : 'No creator routes yet'}
          illustration="🗺"
          action={savedOnly ? (
            <button type="button" className="btn-secondary" onClick={() => setSavedOnly(false)}>{t('Explore all routes')}</button>
          ) : isAuthed && (
            <Link to="/creator-routes/new" className="btn-primary">
              <Plus size={16} /> {t('Create a route')}
            </Link>
          )}
        >
          {savedOnly
            ? t('Save a published route to find it here later.')
            : t('Create a route from a travel video or blog by adding its confirmed stops and booking links.')}
        </Empty>
      )}
    </div>
  )
}

export function CreatorRouteDetail() {
  const { id } = useParams()
  const { user, isAuthed } = useAuth()
  const { t } = useLanguage()
  const [itinerary, setItinerary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    creatorItineraryApi.get(id)
      .then(({ itinerary: result }) => {
        if (active) setItinerary(result)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id])

  if (loading) return <Spinner label="Loading creator route…" />
  if (error || !itinerary) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <ErrorBox error={error || t('Creator route not found')} />
        <Link to="/creator-routes" className="btn-secondary mt-4"><ArrowLeft size={14} /> {t('Back to creator routes')}</Link>
      </div>
    )
  }

  const isOwner = isAuthed && String(itinerary.creator?._id) === String(user?._id)
  const days = itinerary.stops.reduce((grouped, stop) => {
    const day = stop.dayNumber || 1
    if (!grouped[day]) grouped[day] = []
    grouped[day].push(stop)
    return grouped
  }, {})
  const budgets = estimateRouteBudgets(itinerary)
  const distance = routeDistanceKm(itinerary.stops)

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link to="/creator-routes" className="mb-5 inline-flex items-center gap-1 text-sm text-soot hover:text-ink">
        <ArrowLeft size={14} /> {t('Back to creator routes')}
      </Link>
      <PageHeader
        eyebrow={`${itinerary.destination?.name || ''}, ${itinerary.destination?.country || ''}`}
        title={itinerary.title}
        aside={isOwner && (
          <Link to={`/creator-routes/${itinerary._id}/edit`} className="btn-secondary">
            {t('Edit route')}
          </Link>
        )}
      >
        {itinerary.description}
      </PageHeader>

      <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <Link
          to={itinerary.creator?._id ? `/creator-routes?creator=${itinerary.creator._id}` : '/creator-routes'}
          className="inline-flex items-center gap-3 text-sm text-soot hover:text-clay-700"
        >
          <span className="grid h-10 w-10 place-items-center rounded-full text-sm font-semibold text-white" style={{ backgroundColor: itinerary.creator?.avatarColor || '#9b5b42' }}>
            {itinerary.creator?.name?.slice(0, 1).toUpperCase() || 'T'}
          </span>
          <span>
            <span className="block text-xs text-stone">{t('Created by')}</span>
            <span className="font-semibold">{itinerary.creator?.name || t('Travel creator')}</span>
          </span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {itinerary.status === 'published' && (
            <CreatorRouteActions itinerary={itinerary} onUpdate={(patch) => setItinerary((current) => ({ ...current, ...patch }))} />
          )}
          <a href={itinerary.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary !py-2 text-xs">
            {t('Original source')} <ExternalLink size={14} />
          </a>
        </div>
      </div>

      <div className="note mb-6 text-sm">
        {t('Check stop details, availability, and booking terms with each provider. Smart Travel does not process these bookings.')}
      </div>

      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3 p-4">
          <CalendarDays size={18} className="text-clay-700" />
          <div><p className="font-semibold">{routeDuration(itinerary) || '—'} {t('days')}</p><p className="text-xs text-stone">{t('Trip duration')}</p></div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <MapPin size={18} className="text-clay-700" />
          <div><p className="font-semibold">{itinerary.stops.length} {t('stops')}</p><p className="text-xs text-stone">{t('Planned places')}</p></div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <Route size={18} className="text-clay-700" />
          <div>
            <p className="font-semibold">{distance == null ? t('Unavailable') : `${Math.round(distance)} km`}</p>
            <p className="text-xs text-stone">{distance == null ? t('Add coordinates to map this route') : t('Approx. straight-line distance')}</p>
          </div>
        </div>
      </section>

      {budgets && (
        <section className="card mb-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">{t('Estimated per-person budget')}</p>
              <h2 className="mt-1 font-display text-2xl font-semibold">{t('Destination daily-cost baseline')}</h2>
            </div>
            <span className="rounded-full bg-butter/50 px-3 py-1 text-xs text-soot">{routeDuration(itinerary)} {t('days')}</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              ['budget', t('Budget')],
              ['mid', t('Mid-range')],
              ['luxury', t('Premium')],
            ].map(([key, label]) => (
              <div key={key} className={`rounded-2xl p-4 ${key === 'mid' ? 'bg-[#f3e5d8]' : 'bg-cream/60'}`}>
                <p className="text-xs font-medium text-stone">{label}</p>
                <p className="mt-1 text-xl font-semibold">{formatRouteCost(budgets[key], budgets.currency)}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-5 text-stone">{t('Estimated from the destination catalog daily average × itinerary days. This is not a creator-quoted price and excludes transport to the destination and unpriced stops.')}</p>
        </section>
      )}

      <RouteMap stops={itinerary.stops} t={t} />

      <div className="space-y-6">
        {Object.keys(days).map(Number).sort((a, b) => a - b).map((dayNumber) => {
          const stops = days[dayNumber]
          const routeUrl = directionsUrl(stops, itinerary.destination)
          return (
            <section key={dayNumber} className="card overflow-hidden">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-sand/60 bg-cream/40 px-5 py-4">
                <h2 className="font-display text-2xl font-semibold">{t('Day')} {dayNumber}</h2>
                {routeUrl && (
                  <a href={routeUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary !py-1.5 text-xs">
                    <MapPin size={14} /> {t('Open route in Maps')} <ExternalLink size={12} />
                  </a>
                )}
              </header>
              <ol className="divide-y divide-sand/50">
                {stops.map((stop, index) => (
                  <li key={stop._id || `${dayNumber}-${index}`} className="flex gap-4 p-5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-clay-100 text-sm font-semibold text-clay-800">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone">{t(stop.kind)}</p>
                      <h3 className="mt-1 text-lg font-semibold">{stop.name}</h3>
                      <p className="mt-1 text-sm text-soot">{stop.address}</p>
                      {stop.description && <p className="mt-2 text-sm text-soot">{stop.description}</p>}
                      {stop.bookingUrl ? (
                        <a href={stop.bookingUrl} target="_blank" rel="noopener noreferrer" className="btn-primary mt-3 !py-1.5 text-sm">
                          {t('Book this stop')} <ExternalLink size={14} />
                        </a>
                      ) : (
                        <p className="mt-3 text-xs text-stone">{t('No booking link provided for this stop.')}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function CreatorRouteEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const duplicateId = searchParams.get('duplicate')
  const navigate = useNavigate()
  const { t } = useLanguage()
  const formRef = useRef(null)
  const [destinations, setDestinations] = useState([])
  const [form, setForm] = useState({
    title: '',
    description: '',
    destination: '',
    sourceUrl: '',
  })
  const [stops, setStops] = useState([newStop()])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const destinationData = await destinationApi.list({ sort: 'name' })
        if (active) setDestinations(destinationData.destinations)

        const sourceId = id || duplicateId
        if (sourceId) {
          const { itinerary } = await creatorItineraryApi.get(sourceId)
          if (active) {
            setForm({
              title: duplicateId && !id ? `${t('Copy of')} ${itinerary.title}`.slice(0, 100) : itinerary.title,
              description: itinerary.description || '',
              destination: itinerary.destination?._id || '',
              sourceUrl: itinerary.sourceUrl,
              status: duplicateId && !id ? undefined : itinerary.status,
            })
            setStops(itinerary.stops.map((stop) => ({
              name: stop.name,
              kind: stop.kind,
              address: stop.address,
              description: stop.description || '',
              bookingUrl: stop.bookingUrl || '',
              dayNumber: stop.dayNumber || 1,
              coordinates: stop.coordinates || {},
            })))
          }
        }
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => { active = false }
  }, [id, duplicateId, t])

  const routeIsPublished = form.status === 'published'

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }))
  const updateStop = (index, patch) => {
    setStops((current) => current.map((stop, stopIndex) => (
      stopIndex === index ? { ...stop, ...patch } : stop
    )))
  }
  const updateStopCoordinate = (index, coordinate, value) => {
    const stop = stops[index]
    const nextCoordinates = {
      ...(stop.coordinates || {}),
      [coordinate]: value === '' ? undefined : Number(value),
    }
    if (Object.values(nextCoordinates).every((number) => number === undefined)) {
      updateStop(index, { coordinates: undefined })
    } else {
      updateStop(index, { coordinates: nextCoordinates })
    }
  }

  const saveRoute = async (status) => {
    if (saving || !formRef.current?.reportValidity()) return
    if (status === 'published' && !stops.length) {
      setError(t('Add at least one stop before publishing.'))
      return
    }
    if (stops.some((stop) => (
      Boolean(stop.coordinates?.lat !== undefined) !== Boolean(stop.coordinates?.lng !== undefined)
    ))) {
      setError(t('Enter both latitude and longitude, or leave both blank.'))
      return
    }

    setSaving(true)
    setError('')
    const body = {
      ...form,
      stops: stops.map((stop) => ({
        ...stop,
        coordinates: stop.coordinates?.lat !== undefined
          ? { lat: stop.coordinates.lat, lng: stop.coordinates.lng }
          : undefined,
      })),
      status,
    }
    try {
      const result = id
        ? await creatorItineraryApi.update(id, body)
        : await creatorItineraryApi.create(body)
      navigate(`/creator-routes/${result._id}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Spinner label="Loading route editor…" />

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link to="/creator-routes" className="mb-5 inline-flex items-center gap-1 text-sm text-soot hover:text-ink">
        <ArrowLeft size={14} /> {t('Back to creator routes')}
      </Link>
      <PageHeader
        eyebrow={t('Creator tools')}
        title={id ? t('Edit curated route') : duplicateId ? t('Customize a route') : t('Create a curated route')}
      >
        {t('Add the source and manually confirm every venue, address, and booking link. Smart Travel does not scrape or book from the source.')}
      </PageHeader>

      {duplicateId && !id && (
        <div className="note mb-5 text-sm">{t('This creates a separate copy under your profile. Review the stops and source before publishing.')}</div>
      )}
      {routeIsPublished && (
        <div className="note mb-5 text-sm">{t('This route is public. Saving changes keeps it published.')}</div>
      )}
      <ErrorBox error={error} className="mb-5" />

      <form ref={formRef} onSubmit={(event) => { event.preventDefault(); saveRoute('published') }} className="space-y-6">
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="text-xl font-semibold">{t('Route details')}</h2>
          <div>
            <label className="label" htmlFor="creator-route-title">{t('Route title')}</label>
            <input id="creator-route-title" className="input" value={form.title} onChange={(event) => updateForm('title', event.target.value)} required maxLength={100} />
          </div>
          <div>
            <label className="label" htmlFor="creator-route-destination">{t('Destination')}</label>
            <select id="creator-route-destination" className="input" value={form.destination} onChange={(event) => updateForm('destination', event.target.value)} required>
              <option value="">{t('Choose a destination')}</option>
              {destinations.map((destination) => (
                <option key={destination._id} value={destination._id}>{destination.name}, {destination.country}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="creator-route-source">{t('Original video or blog URL')}</label>
            <input
              id="creator-route-source"
              type="url"
              inputMode="url"
              pattern="https://.*"
              className="input"
              value={form.sourceUrl}
              onChange={(event) => updateForm('sourceUrl', event.target.value)}
              placeholder="https://…"
              required
              maxLength={2048}
            />
            <p className="mt-1 text-xs text-stone">{t('Paste the public link. You will review and enter the route stops yourself.')}</p>
          </div>
          <div>
            <label className="label" htmlFor="creator-route-description">{t('Introduction')}</label>
            <textarea id="creator-route-description" className="input min-h-24" value={form.description} onChange={(event) => updateForm('description', event.target.value)} maxLength={1000} />
          </div>
        </section>

        <section className="card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{t('Confirmed route stops')}</h2>
              <p className="mt-1 text-sm text-soot">{t('Use the exact place name and address. Add a direct HTTPS booking link when available.')}</p>
            </div>
            <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setStops((current) => [...current, newStop(current.at(-1)?.dayNumber || 1)])} disabled={stops.length >= 30}>
              <Plus size={15} /> {t('Add stop')}
            </button>
          </div>

          {stops.map((stop, index) => (
            <fieldset key={index} className="rounded-xl border border-sand p-4">
              <legend className="px-2 text-sm font-semibold">{t('Stop')} {index + 1}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor={`stop-name-${index}`}>{t('Place name')}</label>
                  <input id={`stop-name-${index}`} className="input" value={stop.name} onChange={(event) => updateStop(index, { name: event.target.value })} required maxLength={120} />
                </div>
                <div>
                  <label className="label" htmlFor={`stop-kind-${index}`}>{t('Type')}</label>
                  <select id={`stop-kind-${index}`} className="input" value={stop.kind} onChange={(event) => updateStop(index, { kind: event.target.value })}>
                    {STOP_KINDS.map((kind) => <option key={kind} value={kind}>{t(kind)}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`stop-address-${index}`}>{t('Exact address')}</label>
                  <input id={`stop-address-${index}`} className="input" value={stop.address} onChange={(event) => updateStop(index, { address: event.target.value })} required maxLength={250} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`stop-description-${index}`}>{t('Notes')}</label>
                  <textarea id={`stop-description-${index}`} className="input min-h-20" value={stop.description} onChange={(event) => updateStop(index, { description: event.target.value })} maxLength={500} />
                </div>
                <div>
                  <label className="label" htmlFor={`stop-booking-${index}`}>{t('Booking URL (optional)')}</label>
                  <input id={`stop-booking-${index}`} type="url" pattern="https://.*" className="input" value={stop.bookingUrl} onChange={(event) => updateStop(index, { bookingUrl: event.target.value })} placeholder="https://…" maxLength={2048} />
                </div>
                <div>
                  <label className="label" htmlFor={`stop-day-${index}`}>{t('Day number')}</label>
                  <input id={`stop-day-${index}`} type="number" className="input" value={stop.dayNumber} onChange={(event) => updateStop(index, { dayNumber: Number(event.target.value) })} required min={1} max={30} />
                </div>
                <div className="sm:col-span-2">
                  <p className="label">{t('Map coordinates (optional)')}</p>
                  <p className="mb-2 text-xs text-stone">{t('Add both values to show this stop on the route map and include it in distance estimates.')}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs text-stone" htmlFor={`stop-lat-${index}`}>
                      {t('Latitude')}
                      <input id={`stop-lat-${index}`} type="number" inputMode="decimal" step="any" min="-90" max="90" className="input mt-1" value={stop.coordinates?.lat ?? ''} onChange={(event) => updateStopCoordinate(index, 'lat', event.target.value)} />
                    </label>
                    <label className="text-xs text-stone" htmlFor={`stop-lng-${index}`}>
                      {t('Longitude')}
                      <input id={`stop-lng-${index}`} type="number" inputMode="decimal" step="any" min="-180" max="180" className="input mt-1" value={stop.coordinates?.lng ?? ''} onChange={(event) => updateStopCoordinate(index, 'lng', event.target.value)} />
                    </label>
                  </div>
                </div>
              </div>
              <button type="button" className="btn-ghost mt-3 !px-2 text-xs text-clay-700" onClick={() => setStops((current) => current.filter((_, stopIndex) => stopIndex !== index))}>
                <Trash2 size={13} /> {t('Remove stop')}
              </button>
            </fieldset>
          ))}
        </section>

        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn-secondary" disabled={saving} onClick={() => saveRoute('draft')}>
            <Save size={15} /> {saving ? t('Saving…') : t('Save draft')}
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            <ExternalLink size={15} /> {saving ? t('Saving…') : id && routeIsPublished ? t('Save and publish') : t('Publish route')}
          </button>
        </div>
      </form>
    </div>
  )
}
