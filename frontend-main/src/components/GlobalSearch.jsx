import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Clock3,
  Compass,
  MapPin,
  Mic,
  Search,
  Sparkles,
  VolumeX,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { destinationApi, searchApi } from '../services/api'
import { useAuth } from '../context/authContext'
import { useLanguage } from '../context/LanguageContext'
import { convertCurrency, normalizeCurrency } from '../services/currency'
import DestinationCard from './explore/DestinationCard'
import { Empty, ErrorBox, money } from './ui'
import './global-search.css'

const TravelGlobe = lazy(() => import('./home/TravelGlobe'))
const RECENT_SEARCH_LIMIT = 6
const TRAVEL_TYPES = [
  'adventure',
  'beach',
  'culture',
  'food',
  'history',
  'mountains',
  'nature',
  'nightlife',
  'wellness',
]
const BUDGET_LEVELS = ['budget', 'mid', 'luxury']

function getInitialFilters(params) {
  const budgetLevel = params.get('budgetLevel')
  const durationDays = Number(params.get('durationDays'))
  const maxBudget = params.get('maxBudget') || ''

  return {
    budgetLevel: BUDGET_LEVELS.includes(budgetLevel) ? budgetLevel : 'mid',
    durationDays: [3, 5, 7, 10].includes(durationDays) ? durationDays : 5,
    travelType: params.get('travelType') || '',
    maxBudget,
  }
}

function resultParams(query, filters) {
  const params = {
    q: query,
    budgetLevel: filters.budgetLevel,
    durationDays: String(filters.durationDays),
  }
  if (filters.travelType) params.travelType = filters.travelType
  if (filters.maxBudget) params.maxBudget = filters.maxBudget
  return params
}

function SearchLoading() {
  return (
    <div className="search-loading" role="status" aria-label="Searching destinations">
      <div className="search-loading__cards">
        {[0, 1, 2].map((item) => <div key={item} className="search-skeleton" />)}
      </div>
      <div className="search-skeleton search-skeleton--map" />
    </div>
  )
}

export default function GlobalSearch() {
  const { user } = useAuth()
  const { language, locale, t } = useLanguage()
  const [searchParams, setSearchParams] = useSearchParams()
  const reducedMotion = useReducedMotion()
  const currency = normalizeCurrency(user?.preferences?.currency)
  const recentStorageKey = `smart-travel.recent-searches.${user?._id || 'account'}`
  const [initialSearch] = useState(() => ({
    query: searchParams.get('q') || '',
    filters: getInitialFilters(searchParams),
  }))

  const [query, setQuery] = useState(initialSearch.query)
  const [filters, setFilters] = useState(initialSearch.filters)
  const [budgetDraft, setBudgetDraft] = useState(() => (
    initialSearch.filters.maxBudget
      ? String(convertCurrency(Number(initialSearch.filters.maxBudget), currency))
      : ''
  ))
  const [results, setResults] = useState(null)
  const [hasSearched, setHasSearched] = useState(Boolean(initialSearch.query))
  const [loading, setLoading] = useState(Boolean(initialSearch.query))
  const [error, setError] = useState('')
  const [popular, setPopular] = useState([])
  const [popularLoading, setPopularLoading] = useState(true)
  const [popularError, setPopularError] = useState('')
  const [recentState] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(recentStorageKey) || '[]')
      if (!Array.isArray(stored) || stored.some((item) => typeof item !== 'string')) {
        throw new Error('Stored recent searches are invalid')
      }
      return { searches: stored.slice(0, RECENT_SEARCH_LIMIT), error: '' }
    } catch {
      return {
        searches: [],
        error: 'Recent searches could not be loaded from this browser.',
      }
    }
  })
  const [recentSearches, setRecentSearches] = useState(recentState.searches)
  const [recentError, setRecentError] = useState(recentState.error)
  const [suggestions, setSuggestions] = useState([])
  const [suggestionQuery, setSuggestionQuery] = useState('')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionError, setSuggestionError] = useState('')
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [listening, setListening] = useState(false)
  const searchRequest = useRef(0)
  const suggestionRequest = useRef(0)
  const recognitionRef = useRef(null)
  const searchInputRef = useRef(null)

  const recordRecentSearch = useCallback((value) => {
    const term = value.trim()
    if (!term) return

    let stored = []
    try {
      const parsed = JSON.parse(localStorage.getItem(recentStorageKey) || '[]')
      if (Array.isArray(parsed)) stored = parsed.filter((item) => typeof item === 'string')
    } catch {
      setRecentError(t('Recent searches could not be loaded from this browser.'))
    }
    const next = [
      term,
      ...stored.filter((item) => item.toLowerCase() !== term.toLowerCase()),
    ].slice(0, RECENT_SEARCH_LIMIT)
    setRecentSearches(next)

    try {
      localStorage.setItem(recentStorageKey, JSON.stringify(next))
      setRecentError('')
    } catch {
      setRecentError(t('Recent searches could not be saved in this browser.'))
    }
  }, [recentStorageKey, t])
  const runSearch = useCallback(async (value, nextFilters = filters) => {
    const term = value.trim()
    if (term.length < 2) {
      setError(t('Enter at least two characters to search'))
      setResults(null)
      setHasSearched(false)
      searchInputRef.current?.focus()
      return
    }

    const requestId = ++searchRequest.current
    setQuery(term)
    setFilters(nextFilters)
    setHasSearched(true)
    setLoading(true)
    setError('')
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    setSearchParams(resultParams(term, nextFilters), { replace: true })

    try {
      const data = await searchApi.search(term, {
        budgetLevel: nextFilters.budgetLevel,
        durationDays: nextFilters.durationDays,
        travelType: nextFilters.travelType || undefined,
        maxBudget: nextFilters.maxBudget || undefined,
      })
      if (requestId !== searchRequest.current) return
      setResults(data)
      recordRecentSearch(term)
    } catch (requestError) {
      if (requestId === searchRequest.current) {
        setError(requestError.message)
        setResults(null)
      }
    } finally {
      if (requestId === searchRequest.current) setLoading(false)
    }
  }, [filters, recordRecentSearch, setSearchParams, t])

  useEffect(() => {
    let active = true
    destinationApi.list({ sort: 'popular', limit: 6 })
      .then((data) => {
        if (active) setPopular(data.destinations || [])
      })
      .catch((requestError) => {
        if (active) setPopularError(requestError.message)
      })
      .finally(() => {
        if (active) setPopularLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const term = initialSearch.query.trim()
    if (!term) return undefined

    let active = true
    const requestId = ++searchRequest.current
    searchApi.search(term, {
      budgetLevel: initialSearch.filters.budgetLevel,
      durationDays: initialSearch.filters.durationDays,
      travelType: initialSearch.filters.travelType || undefined,
      maxBudget: initialSearch.filters.maxBudget || undefined,
    })
      .then((data) => {
        if (active && requestId === searchRequest.current) {
          setResults(data)
          recordRecentSearch(term)
        }
      })
      .catch((requestError) => {
        if (active && requestId === searchRequest.current) {
          setError(requestError.message)
          setResults(null)
        }
      })
      .finally(() => {
        if (active && requestId === searchRequest.current) setLoading(false)
      })

    return () => {
      active = false
      if (requestId === searchRequest.current) searchRequest.current += 1
    }
  }, [initialSearch, recordRecentSearch])

  useEffect(() => {
    const term = query.trim()
    if (!suggestionsOpen || term.length < 2) return undefined

    const timer = setTimeout(() => {
      const requestId = ++suggestionRequest.current
      setSuggestionsLoading(true)
      setSuggestionError('')
      searchApi.search(term)
        .then((data) => {
          if (requestId !== suggestionRequest.current) return
          const items = [
            ...(data.destinations || []).map((destination) => ({
              key: `destination-${destination._id}`,
              kind: 'destination',
              label: destination.name,
              detail: destination.country,
              value: destination.name,
            })),
            ...(data.activities || []).map((activity) => ({
              key: `activity-${activity._id}`,
              kind: 'activity',
              label: activity.name,
              detail: [activity.destination?.name, activity.destination?.country].filter(Boolean).join(', '),
              value: activity.name,
            })),
          ]
          setSuggestions(items.slice(0, 8))
          setSuggestionQuery(term)
        })
        .catch((requestError) => {
          if (requestId === suggestionRequest.current) setSuggestionError(requestError.message)
        })
        .finally(() => {
          if (requestId === suggestionRequest.current) setSuggestionsLoading(false)
        })
    }, 240)

    return () => {
      clearTimeout(timer)
      suggestionRequest.current += 1
    }
  }, [query, suggestionsOpen])

  useEffect(() => () => recognitionRef.current?.abort(), [])

  const submitSearch = (event) => {
    event?.preventDefault()
    const draft = budgetDraft.trim()
    const amount = Number(draft)
    if (draft && (!Number.isFinite(amount) || amount <= 0)) {
      setError(t('Enter a total budget greater than zero.'))
      return
    }
    const maxBudget = draft ? String(convertCurrency(amount, 'USD', currency)) : ''
    void runSearch(query, { ...filters, maxBudget })
  }

  const selectSearch = (value) => {
    const draft = budgetDraft.trim()
    const amount = Number(draft)
    if (draft && (!Number.isFinite(amount) || amount <= 0)) {
      setError(t('Enter a total budget greater than zero.'))
      return
    }
    const maxBudget = draft ? String(convertCurrency(amount, 'USD', currency)) : ''
    void runSearch(value, { ...filters, maxBudget })
  }

  const startVoiceSearch = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setError(t('Voice search is not supported in this browser.'))
      return
    }

    const recognition = new Recognition()
    recognition.lang = language === 'hi' ? 'hi-IN' : 'en-US'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim()
      if (!transcript) {
        setError(t('No speech was recognized. Please try again.'))
        return
      }
      setQuery(transcript)
      selectSearch(transcript)
    }
    recognition.onerror = (event) => {
      setError(event.error === 'not-allowed'
        ? t('Microphone access was denied. Allow it in your browser settings and try again.')
        : t('No speech was recognized. Please try again.'))
    }
    recognition.onend = () => {
      setListening(false)
      recognitionRef.current = null
    }

    try {
      recognitionRef.current = recognition
      setListening(true)
      setError('')
      recognition.start()
    } catch {
      recognitionRef.current = null
      setListening(false)
      setError(t('Voice search is not supported in this browser.'))
    }
  }

  const toggleVoiceSearch = () => {
    if (listening) recognitionRef.current?.stop()
    else startVoiceSearch()
  }

  const suggestionItems = suggestionQuery === query.trim() ? suggestions : []
  const resultCount = results
    ? results.destinations.length + results.activities.length + results.trips.length
    : 0
  const mapDestinations = useMemo(() => {
    const seen = new Set()
    const candidates = [
      ...(results?.destinations || []),
      ...(results?.activities || []).map((activity) => activity.destination).filter(Boolean),
    ]
    return candidates.filter((destination) => {
      const id = String(destination._id)
      const coordinates = destination.coordinates
      if (
        seen.has(id)
        || coordinates?.lat == null
        || coordinates?.lng == null
        || !Number.isFinite(Number(coordinates.lat))
        || !Number.isFinite(Number(coordinates.lng))
      ) return false
      seen.add(id)
      return true
    }).slice(0, 7)
  }, [results])

  const clearRecentSearches = () => {
    try {
      localStorage.removeItem(recentStorageKey)
      setRecentSearches([])
      setRecentError('')
    } catch {
      setRecentError(t('Recent searches could not be cleared in this browser.'))
    }
  }

  return (
    <div className="global-search-page">
      <header className="global-search-hero">
        <div className="global-search-hero__copy">
          <p className="eyebrow">{t('Search, with a little more direction')}</p>
          <h1>{t('Your next trip starts with a good question.')}</h1>
          <p>{t('Find places, local experiences, and your saved trip plans—all in one thoughtful search.')}</p>
        </div>

        <form className="global-search-panel" onSubmit={submitSearch}>
          <div className="global-search-input-wrap">
            <div className="global-search-input">
              <Search size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="global-travel-search">{t('Search destination, activity, country, or city')}</label>
              <input
                ref={searchInputRef}
                id="global-travel-search"
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestionsOpen && query.trim().length >= 2}
                aria-controls="global-search-suggestions"
                aria-activedescendant={activeSuggestion >= 0 ? `global-search-option-${activeSuggestion}` : undefined}
                autoComplete="off"
                value={query}
                onFocus={() => {
                  if (query.trim().length >= 2) {
                    setSuggestionsOpen(true)
                    setSuggestionsLoading(true)
                  }
                }}
                onChange={(event) => {
                  const nextQuery = event.target.value
                  setQuery(nextQuery)
                  setSuggestionError('')
                  setActiveSuggestion(-1)
                  setSuggestionsOpen(true)
                  setSuggestionsLoading(nextQuery.trim().length >= 2)
                  setHasSearched(false)
                  setError('')
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setSuggestionsOpen(true)
                    setActiveSuggestion((current) => Math.min(current + 1, suggestionItems.length - 1))
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setActiveSuggestion((current) => Math.max(current - 1, 0))
                  } else if (event.key === 'Escape') {
                    setSuggestionsOpen(false)
                    setActiveSuggestion(-1)
                  } else if (event.key === 'Enter' && activeSuggestion >= 0 && suggestionItems[activeSuggestion]) {
                    event.preventDefault()
                    selectSearch(suggestionItems[activeSuggestion].value)
                  }
                }}
                placeholder={t('Try “Kyoto”, “street food”, or “Japan”…')}
                maxLength={100}
              />
              {query && (
                <button
                  type="button"
                  className="global-search-clear"
                  aria-label={t('Clear search')}
                  onClick={() => {
                    setQuery('')
                    setResults(null)
                    setHasSearched(false)
                    setLoading(false)
                    searchRequest.current += 1
                    setError('')
                    setSuggestionsOpen(false)
                    setSearchParams({}, { replace: true })
                    searchInputRef.current?.focus()
                  }}
                >
                  <X size={17} />
                </button>
              )}
              <button
                type="button"
                className="global-search-voice"
                onClick={toggleVoiceSearch}
                aria-label={t(listening ? 'Stop voice search' : 'Start voice search')}
                title={t(listening ? 'Stop voice search' : 'Start voice search')}
                disabled={loading}
              >
                {listening ? <VolumeX size={19} /> : <Mic size={19} />}
              </button>
            </div>

            <AnimatePresence>
              {suggestionsOpen && query.trim().length >= 2 && (
                <motion.div
                  className="global-search-suggestions"
                  id="global-search-suggestions"
                  role="listbox"
                  initial={reducedMotion ? false : { opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -5 }}
                  transition={{ duration: 0.16 }}
                >
                  {suggestionsLoading && suggestionQuery !== query.trim() ? (
                    <p className="global-search-suggestion-note">{t('Finding matching places and experiences')}…</p>
                  ) : suggestionError ? (
                    <p className="global-search-suggestion-note" role="alert">{t(suggestionError)}</p>
                  ) : suggestionItems.length > 0 ? (
                    suggestionItems.map((item, index) => (
                      <button
                        key={item.key}
                        id={`global-search-option-${index}`}
                        type="button"
                        role="option"
                        aria-selected={activeSuggestion === index}
                        className={activeSuggestion === index ? 'global-search-option is-active' : 'global-search-option'}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectSearch(item.value)}
                      >
                        <span className="global-search-option__icon">
                          {item.kind === 'destination' ? <MapPin size={16} /> : <Sparkles size={16} />}
                        </span>
                        <span className="global-search-option__copy">
                          <strong>{item.label}</strong>
                          <small>{item.detail || t(item.kind)}</small>
                        </span>
                        <span className="global-search-option__kind">{t(item.kind)}</span>
                      </button>
                    ))
                  ) : (
                    <p className="global-search-suggestion-note">{t('No matching suggestions yet. Press Enter to search the full catalog.')}</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="global-search-filter-row">
            <label>
              <span>{t('Travel style')}</span>
              <select
                value={filters.budgetLevel}
                onChange={(event) => setFilters((current) => ({ ...current, budgetLevel: event.target.value }))}
              >
                <option value="budget">{t('Budget')}</option>
                <option value="mid">{t('Mid-range')}</option>
                <option value="luxury">{t('Premium')}</option>
              </select>
            </label>
            <label>
              <span>{t('Trip length')}</span>
              <select
                value={filters.durationDays}
                onChange={(event) => setFilters((current) => ({ ...current, durationDays: Number(event.target.value) }))}
              >
                <option value={3}>{t('3 days')}</option>
                <option value={5}>{t('5 days')}</option>
                <option value={7}>{t('7 days')}</option>
                <option value={10}>{t('10 days')}</option>
              </select>
            </label>
            <label>
              <span>{t('Travel type')}</span>
              <select
                value={filters.travelType}
                onChange={(event) => setFilters((current) => ({ ...current, travelType: event.target.value }))}
              >
                <option value="">{t('Any type')}</option>
                {TRAVEL_TYPES.map((type) => <option key={type} value={type}>{t(type)}</option>)}
              </select>
            </label>
            <label className="global-search-budget">
              <span>{t('Max total per person ({currency})', { currency })}</span>
              <input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={budgetDraft}
                onChange={(event) => setBudgetDraft(event.target.value)}
                placeholder={t('No limit')}
              />
            </label>
            <button type="submit" className="global-search-submit" disabled={loading}>
              <Search size={17} /> {t(loading ? 'Searching…' : 'Search')}
            </button>
          </div>

          <p className="global-search-disclaimer">
            {t('Trip totals are rough per-person estimates based on catalog daily costs × trip length. They are not booking quotes.')}
          </p>
        </form>

        {listening && <p className="global-search-listening" role="status">{t('Listening')}…</p>}
        <ErrorBox error={error} className="global-search-error" />
      </header>

      <div className="global-search-content">
        {!hasSearched && (
          <div className="global-search-discovery">
            <section className="global-search-discovery__section" aria-label={t('Recent searches')}>
              <div className="global-search-section-title">
                <div>
                  <p className="eyebrow">{t('Pick up where you left off')}</p>
                  <h2><Clock3 size={18} /> {t('Recent searches')}</h2>
                </div>
                {recentSearches.length > 0 && (
                  <button type="button" className="global-search-text-button" onClick={clearRecentSearches}>
                    {t('Clear')}
                  </button>
                )}
              </div>
              {recentError && <p className="global-search-inline-error" role="alert">{t(recentError)}</p>}
              {recentSearches.length > 0 ? (
                <div className="global-search-chips">
                  {recentSearches.map((item) => (
                    <button key={item} type="button" onClick={() => selectSearch(item)}>
                      <Clock3 size={13} /> {item}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="global-search-muted">{t('Your recent searches will appear here on this device.')}</p>
              )}
            </section>

            <section className="global-search-discovery__section" aria-label={t('Popular destination searches')}>
              <div className="global-search-section-title">
                <div>
                  <p className="eyebrow">{t('From the destination catalog')}</p>
                  <h2><Sparkles size={18} /> {t('Popular places to start')}</h2>
                </div>
              </div>
              {popularError && <ErrorBox error={popularError} onRetry={() => window.location.reload()} />}
              {popularLoading ? (
                <div className="global-search-popular-skeleton" aria-label={t('Loading popular destinations')}>
                  {[0, 1, 2, 3].map((item) => <span key={item} />)}
                </div>
              ) : (
                <div className="global-search-popular">
                  {popular.map((destination) => (
                    <button
                      type="button"
                      key={destination._id}
                      onClick={() => selectSearch(destination.name)}
                    >
                      <MapPin size={14} />
                      <span><strong>{destination.name}</strong><small>{destination.country}</small></span>
                      <ArrowRight size={14} />
                    </button>
                  ))}
                  {!popular.length && !popularError && (
                    <p className="global-search-muted">{t('Popular places will appear when the destination catalog is available.')}</p>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {loading && hasSearched ? (
          <SearchLoading />
        ) : hasSearched && results ? (
          <section className="global-search-results" aria-live="polite">
            <div className="global-search-results__heading">
              <div>
                <p className="eyebrow">{t('Your search, mapped out')}</p>
                <h2>{t('Results for “{query}”', { query: results.query })}</h2>
                <p>{t('{count} matching results', { count: resultCount })}</p>
              </div>
              <button
                type="button"
                className="global-search-text-button"
                onClick={() => {
                  setQuery('')
                  setResults(null)
                  setHasSearched(false)
                  setLoading(false)
                  searchRequest.current += 1
                  setError('')
                  setSearchParams({}, { replace: true })
                  searchInputRef.current?.focus()
                }}
              >
                {t('New search')}
              </button>
            </div>
            <p className="global-search-results__filter-note">
              {t('Style, length, and total budget shape destination estimates. Travel type filters destinations and matching activity categories; your trips remain query matches.')}
            </p>

            {resultCount === 0 ? (
              <Empty title="No results found" illustration="🧭">
                {t('Try another destination, country, city, or activity. You can also clear a travel type or raise your budget.')}
              </Empty>
            ) : (
              <div className="global-search-results-layout">
                <div className="global-search-result-sections">
                  {results.destinations.length > 0 && (
                    <motion.section
                      className="global-search-result-section"
                      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32 }}
                    >
                      <div className="global-search-result-section__title">
                        <h3>{t('Destinations')}</h3>
                        <span>{results.destinations.length}</span>
                      </div>
                      <div className="global-search-destination-grid">
                        {results.destinations.map((destination, index) => {
                          const perDay = destination.dailyCost?.[filters.budgetLevel]
                          const total = perDay == null ? null : convertCurrency(perDay * filters.durationDays, currency)
                          return (
                            <motion.div
                              key={destination._id}
                              initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.28, delay: reducedMotion ? 0 : Math.min(index * 0.045, 0.22) }}
                            >
                              <DestinationCard destination={destination} budgetLevel={filters.budgetLevel} />
                              {total != null && (
                                <p className="global-search-estimate">
                                  <span>{t('Approx. {days} days · per person', { days: filters.durationDays })}</span>
                                  <strong>{money(total, currency, locale)}</strong>
                                </p>
                              )}
                            </motion.div>
                          )
                        })}
                      </div>
                    </motion.section>
                  )}

                  {results.activities.length > 0 && (
                    <motion.section
                      className="global-search-result-section"
                      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.08 }}
                    >
                      <div className="global-search-result-section__title">
                        <h3>{t('Activities and experiences')}</h3>
                        <span>{results.activities.length}</span>
                      </div>
                      <div className="global-search-activity-list">
                        {results.activities.map((activity, index) => {
                          const destination = activity.destination
                          const href = destination?.slug ? `/explore/${destination.slug}` : '/explore'
                          return (
                            <motion.div
                              key={activity._id}
                              initial={reducedMotion ? false : { opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.24, delay: reducedMotion ? 0 : Math.min(index * 0.025, 0.18) }}
                            >
                              <Link to={href} className="global-search-activity">
                                <span className="global-search-activity__icon"><Sparkles size={17} /></span>
                                <span className="global-search-activity__copy">
                                  <strong>{activity.name}</strong>
                                  <span>{[destination?.name, destination?.country].filter(Boolean).join(', ') || activity.neighborhood}</span>
                                  {activity.description && <small>{activity.description}</small>}
                                </span>
                                <span className="global-search-activity__meta">
                                  <span>{t(activity.category)}</span>
                                  <small><Clock3 size={12} /> {activity.durationHours}h</small>
                                  <small>{activity.cost === 0 ? t('Free') : money(convertCurrency(activity.cost, currency), currency, locale)}</small>
                                </span>
                              </Link>
                            </motion.div>
                          )
                        })}
                      </div>
                    </motion.section>
                  )}

                  {results.trips.length > 0 && (
                    <motion.section
                      className="global-search-result-section"
                      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.12 }}
                    >
                      <div className="global-search-result-section__title">
                        <h3>{t('Your trips')}</h3>
                        <span>{results.trips.length}</span>
                      </div>
                      <div className="global-search-trip-list">
                        {results.trips.map((trip) => (
                          <Link key={trip._id} to={`/trips/${trip._id}`} className="global-search-trip">
                            <span className="global-search-activity__icon"><Compass size={17} /></span>
                            <span>
                              <strong>{trip.title || trip.destination?.name}</strong>
                              <small>{[trip.destination?.name, trip.destination?.country].filter(Boolean).join(', ')}</small>
                            </span>
                            <ArrowRight size={16} />
                          </Link>
                        ))}
                      </div>
                    </motion.section>
                  )}
                </div>

                <aside className="global-search-map">
                  <div className="global-search-map__heading">
                    <p className="eyebrow">{t('Explore the matches')}</p>
                    <h3>{t('On the map')}</h3>
                    <p>{t('Choose a marker to open its destination details.')}</p>
                  </div>
                  {mapDestinations.length > 0 ? (
                    <Suspense fallback={<div className="global-search-map__loading" aria-label={t('Loading destination map')} />}>
                      <TravelGlobe destinations={mapDestinations} />
                    </Suspense>
                  ) : (
                    <div className="global-search-map__empty">
                      <MapPin size={24} />
                      <p>{t('Map markers are unavailable for these matches.')}</p>
                    </div>
                  )}
                  {filters.maxBudget && (
                    <p className="global-search-map__note">
                      {t('Destination matches fit the selected style and total budget for {days} days.', { days: filters.durationDays })}
                    </p>
                  )}
                </aside>
              </div>
            )}
          </section>
        ) : hasSearched && error ? (
          <div className="global-search-no-results">
            <Empty title="Search could not be completed" illustration="🧭">
              <span>{t(error)}</span>
            </Empty>
          </div>
        ) : null}
      </div>
    </div>
  )
}
