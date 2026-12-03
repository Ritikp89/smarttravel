import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Compass, ExternalLink, MapPin } from 'lucide-react'
import { destinationApi, externalApi } from '../../services/api'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { normalizeCurrency } from '../../services/currency'
import DestinationCard from './DestinationCard'
import FilterBar from './FilterBar'
import VerifiedTravelOptions from './VerifiedTravelOptions'
import { Empty, ErrorBox, Spinner } from '../ui'
import '../home/home.css'
import './explore.css'

const TravelGlobe = lazy(() => import('../home/TravelGlobe'))

export default function Explore() {
  const { user, isAuthed } = useAuth()
  const { t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [tags, setTags] = useState([])
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [worldwidePlaces, setWorldwidePlaces] = useState([])
  const [worldwideSearch, setWorldwideSearch] = useState('')
  const [worldwideLoading, setWorldwideLoading] = useState(false)
  const [worldwideError, setWorldwideError] = useState(null)
  const worldwideRequest = useRef(0)
  const destinationRequest = useRef(0)
  const worldwideSection = useRef(null)
  const defaultBudgetLevel = ['budget', 'mid', 'luxury'].includes(user?.preferences?.budgetLevel)
    ? user.preferences.budgetLevel
    : 'mid'
  const currency = normalizeCurrency(user?.preferences?.currency)

  const filters = useMemo(
    () => ({
      q: params.get('q') || '',
      region: params.get('region') || '',
      tag: params.get('tag') || '',
      sort: params.get('sort') || 'popular',
      budgetLevel: params.get('budgetLevel') || defaultBudgetLevel,
      maxDaily: params.get('maxDaily') || '',
      season: params.get('season') || '',
    }),
    [defaultBudgetLevel, params]
  )
  const apiFilters = useMemo(
    () => ({
      q: filters.q,
      region: filters.region,
      tag: filters.tag,
      sort: filters.sort,
      budgetLevel: filters.budgetLevel,
      maxDaily: filters.maxDaily || undefined,
    }),
    [filters.budgetLevel, filters.maxDaily, filters.q, filters.region, filters.sort, filters.tag]
  )

  const setFilters = (next) => {
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v && v !== 'popular'))
    setParams(clean, { replace: true })
  }

  useEffect(() => {
    worldwideRequest.current += 1
    setWorldwidePlaces([])
    setWorldwideSearch('')
    setWorldwideError(null)
    setWorldwideLoading(false)
  }, [filters.q])

  useEffect(() => {
    destinationApi.tags().then(setTags).catch(() => {})
  }, [])

  // debounce the search box a touch so we're not hammering the API per keystroke
  useEffect(() => {
    const requestId = ++destinationRequest.current
    setLoading(true)
    setError(null)
    const t = setTimeout(() => {
      destinationApi
        .list(apiFilters)
        .then((result) => {
          if (requestId === destinationRequest.current) setData(result)
        })
        .catch((requestError) => {
          if (requestId === destinationRequest.current) setError(requestError)
        })
        .finally(() => {
          if (requestId === destinationRequest.current) setLoading(false)
        })
    }, filters.q ? 300 : 0)
    return () => {
      clearTimeout(t)
      if (requestId === destinationRequest.current) destinationRequest.current += 1
    }
  }, [apiFilters, filters.q])

  const list = useMemo(() => data?.destinations || [], [data])
  const visibleList = useMemo(() => {
    if (filters.season !== 'best-now') return list
    const month = new Date().getMonth() + 1
    return list.filter((destination) => destination.bestMonths?.includes(month))
  }, [filters.season, list])
  const globeDestinations = useMemo(
    () => visibleList.filter((destination) =>
      Number.isFinite(Number(destination.coordinates?.lat))
      && Number.isFinite(Number(destination.coordinates?.lng))
    ).slice(0, 7),
    [visibleList]
  )
  const searchWorldwide = async () => {
    const query = filters.q.trim()
    if (query.length < 2 || !isAuthed) return

    const requestId = ++worldwideRequest.current
    setWorldwideLoading(true)
    setWorldwideError(null)
    setWorldwideSearch(query)
    try {
      const places = await externalApi.geocode(query)
      if (requestId === worldwideRequest.current) setWorldwidePlaces(places)
    } catch (err) {
      if (requestId === worldwideRequest.current) {
        setWorldwidePlaces([])
        setWorldwideError(err.message)
      }
    } finally {
      if (requestId === worldwideRequest.current) {
        setWorldwideLoading(false)
        window.requestAnimationFrame(() => worldwideSection.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      }
    }
  }

  const planWorldwidePlace = (place) => {
    navigate('/trips/new', { state: { destinationPlace: place } })
  }

  const removeDestination = async (destination) => {
    try {
      await destinationApi.remove(destination._id)
      setData((current) => current
        ? { ...current, count: Math.max(0, current.count - 1), destinations: current.destinations.filter((item) => item._id !== destination._id) }
        : current
      )
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="explore-page mx-auto max-w-7xl px-5 py-10 sm:px-8">
      <header className="explore-intro">
        <div>
          <p className="eyebrow">{t('The world, within reach')}</p>
          <h1>{t('Find a place that feels like yours.')}</h1>
          <p>
            {user?.preferences?.interests?.length
              ? t('Match scores are based on your interest in {interests}.', { interests: user.preferences.interests.slice(0, 3).map((interest) => t(interest)).join(', ') })
              : t('Explore destinations around the world, with practical costs and local highlights. Log in to see how each one matches you.')}
          </p>
        </div>
        <span className="explore-intro__note">{t('Find your somewhere')}</span>
      </header>

      <section className="explore-discovery" aria-label={t('Interactive destination globe')}>
        <div className="explore-discovery__copy">
          <p className="eyebrow">{t('Explore at a different scale')}</p>
          <h2>{t('A world of places, ready to discover.')}</h2>
          <p>{t('Drag to rotate, zoom to explore, or choose a marker to open destination details.')}</p>
          <a href="#explore-results" className="explore-discovery__link">
            {t('Browse destinations')} <ArrowRight size={16} />
          </a>
          <span className="explore-discovery__hint"><Compass size={15} /> {t('Routes and markers come from the destination catalog')}</span>
        </div>
        <div className="explore-discovery__globe">
          {globeDestinations.length > 0 ? (
            <Suspense fallback={<div className="explore-globe-loading" aria-label={t('Loading the interactive globe')} />}>
              <TravelGlobe destinations={globeDestinations} />
            </Suspense>
          ) : loading ? (
            <div className="explore-globe-loading" aria-label={t('Loading destinations')} />
          ) : (
            <p className="explore-globe-empty">{t('The globe will appear when destinations with map coordinates are available.')}</p>
          )}
        </div>
      </section>

      <FilterBar
        filters={filters}
        tags={tags}
        onChange={setFilters}
        onSearchWorldwide={searchWorldwide}
        worldwideLoading={worldwideLoading}
        isAuthed={isAuthed}
        currency={currency}
        defaultBudgetLevel={defaultBudgetLevel}
      />
      <div className="mt-6">
        <VerifiedTravelOptions />
      </div>

      {filters.sort === 'popular' && !filters.q && visibleList.length > 0 && (
        <section className="explore-trending" aria-label={t('Popular and trending places')}>
          <div className="explore-trending__heading">
            <p className="eyebrow">{t('From destination popularity')}</p>
            <h2>{t('Popular and trending')}</h2>
          </div>
          <div className="explore-trending__places">
            {visibleList.slice(0, 4).map((destination, index) => (
              <Link
                key={destination._id}
                to={`/explore/${destination.slug}`}
                className="explore-trend"
              >
                <span className="explore-trend__rank">0{index + 1}</span>
                <span>
                  <strong>{destination.name}</strong>
                  <small>{destination.country}</small>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <div id="explore-results" className="mt-9 scroll-mt-24">
        {loading && !data ? (
          <Spinner label="Fetching destinations…" />
        ) : error ? (
          <ErrorBox error={error} onRetry={() => setFilters({ ...filters })} />
        ) : visibleList.length === 0 ? (
          <Empty title="Nothing matched that" illustration="🗺">
            {filters.season === 'best-now'
              ? t('No destinations in these results are marked as best to visit this month. Try another season or clear the filter.')
              : t("Try a broader search, or clear the filters. We're adding destinations as we go.")}
          </Empty>
        ) : (
          <>
            <p className="mb-4 text-sm text-stone">
              {t(visibleList.length === 1 ? '{count} place' : '{count} places', { count: visibleList.length })}
              {filters.tag && <> {t('tagged')} <span className="text-ink">{t(filters.tag)}</span></>}
              {filters.season === 'best-now' && <> · {t('best this month')}</>}
              {loading && <span className="ml-2 animate-pulse">{t('updating…')}</span>}
            </p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleList.map((d) => (
                <DestinationCard key={d._id} destination={d} budgetLevel={filters.budgetLevel} onDelete={removeDestination} />
              ))}
            </div>
          </>
        )}
      </div>

      <section ref={worldwideSection} className="mt-8 rounded-2xl border border-sand bg-paper p-5 sm:p-6" aria-label={t('Worldwide location search')}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-ink">{t('Search locations worldwide')}</h2>
            <p className="mt-1 text-sm text-stone">{t('Find cities and places beyond our curated destination list.')}</p>
          </div>
        </div>

        {worldwideError && <p role="alert" className="mt-4 text-sm text-clay-700">{worldwideError}</p>}
        {worldwideSearch && !worldwideLoading && !worldwideError && worldwidePlaces.length === 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-stone">{t('No worldwide locations found for “{query}”. Try a city, region, or landmark.', { query: worldwideSearch })}</p>
            <a
              href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(worldwideSearch)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
            >
              {t('Search this keyword on OpenStreetMap')} <ExternalLink size={14} />
            </a>
          </div>
        )}
        {worldwidePlaces.length > 0 && (
          <div className="mt-5">
            <p className="mb-3 text-sm text-stone">{t('Worldwide matches for “{query}”', { query: worldwideSearch })}</p>
            <ul className="divide-y divide-sand rounded-xl border border-sand">
              {worldwidePlaces.map((place, index) => (
                <li key={`${place.lat}-${place.lng}-${index}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <MapPin size={17} className="mt-0.5 shrink-0 text-moss-600" />
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{place.city || place.label.split(',')[0]}</p>
                      <p className="text-sm text-stone">{place.label}</p>
                    </div>
                  </div>
                  {isAuthed && (
                    <button type="button" onClick={() => planWorldwidePlace(place)} className="btn-secondary shrink-0">
                      Plan a trip <ArrowRight size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {worldwidePlaces.some((place) => place.source === 'openstreetmap') && (
              <p className="mt-3 text-xs text-stone">{t('Map data includes OpenStreetMap contributors.')}</p>
            )}
            {worldwidePlaces.some((place) => place.source === 'open-meteo') && (
              <p className="mt-3 text-xs text-stone">{t('Location data from GeoNames via Open-Meteo.')}</p>
            )}
            {worldwidePlaces.some((place) => place.source === 'catalog') && (
              <p className="mt-3 text-xs text-stone">{t('Matches also include the Smart Travel destination catalog.')}</p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
