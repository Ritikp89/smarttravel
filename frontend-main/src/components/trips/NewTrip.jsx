import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { addDays, differenceInCalendarDays, format } from 'date-fns'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Compass,
  ExternalLink,
  Info,
  MapPin,
  Plane,
  Route,
  Sparkles,
  Users,
} from 'lucide-react'
import clsx from 'clsx'
import { destinationApi, tripApi, itineraryApi, budgetApi, externalApi } from '../../services/api'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { BUDGET_LABEL, ErrorBox, INTERESTS, PACE_LABEL, TRAVEL_STYLES, PageHeader, money, Spinner } from '../ui'
import { getDestinationFallback, getDestinationImage } from '../../services/travelImages'
import './trip-planner.css'

const PACE_HELP = {
  relaxed: 'One or two things a day. Long lunches.',
  balanced: 'A proper morning and afternoon, evenings free-ish.',
  packed: 'Up early, back late, see everything.',
}

const STEPS = [
  { title: 'Destination', description: 'Choose your route' },
  { title: 'Travel details', description: 'Dates and travellers' },
  { title: 'Budget', description: 'Set a comfortable range' },
  { title: 'Preferences', description: 'Make it yours' },
  { title: 'Review', description: 'Check the plan' },
]
const BUDGET_CATEGORY_LABELS = {
  accommodation: 'Accommodation',
  food: 'Food',
  activities: 'Activities & tickets',
  transport: 'Local transport',
  flights: 'Getting there',
  misc: 'Other essentials',
}
const coordinatesAreValid = (coordinates) => {
  const lat = Number(coordinates?.lat)
  const lng = Number(coordinates?.lng)
  return coordinates?.lat != null
    && coordinates?.lng != null
    && Number.isFinite(lat)
    && Number.isFinite(lng)
    && lat >= -90
    && lat <= 90
    && lng >= -180
    && lng <= 180
}
const straightLineDistance = (from, to) => {
  if (!coordinatesAreValid(from) || !coordinatesAreValid(to)) return null
  const radians = (value) => (Number(value) * Math.PI) / 180
  const latDelta = radians(Number(to.lat) - Number(from.lat))
  const lngDelta = radians(Number(to.lng) - Number(from.lng))
  const a = Math.min(1, Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(Number(from.lat))) * Math.cos(radians(Number(to.lat))) * Math.sin(lngDelta / 2) ** 2
  )
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
const INDIAN_PLACES = [
  ['New Delhi', 28.6139, 77.2090, ['Delhi', '\u0926\u093f\u0932\u094d\u0932\u0940', '\u0928\u094d\u092f\u0942 \u0926\u093f\u0932\u094d\u0932\u0940']],
  ['Mumbai', 19.0760, 72.8777, ['Bombay', '\u092e\u0941\u0902\u092c\u0908']],
  ['Jaipur', 26.9124, 75.7873, ['\u091c\u092f\u092a\u0941\u0930']],
  ['Goa', 15.2993, 74.1240, []],
  ['Bengaluru', 12.9716, 77.5946, ['Bangalore', '\u092c\u0947\u0902\u0917\u0932\u0941\u0930\u0941']],
  ['Chennai', 13.0827, 80.2707, ['Madras', '\u091a\u0947\u0928\u094d\u0928\u0908']],
  ['Kolkata', 22.5726, 88.3639, ['Calcutta', '\u0915\u094b\u0932\u0915\u093e\u0924\u093e']],
  ['Hyderabad', 17.3850, 78.4867, ['\u0939\u0948\u0926\u0930\u093e\u092c\u093e\u0926']],
  ['Pune', 18.5204, 73.8567, ['\u092a\u0941\u0923\u0947']],
  ['Ahmedabad', 23.0225, 72.5714, ['\u0905\u0939\u092e\u0926\u093e\u092c\u093e\u0926']],
  ['Varanasi', 25.3176, 82.9739, ['Benares', '\u0935\u093e\u0930\u093e\u0923\u0938\u0940']],
  ['Agra', 27.1767, 78.0081, ['\u0906\u0917\u0930\u093e']],
  ['Kochi', 9.9312, 76.2673, ['Cochin']],
  ['Amritsar', 31.6340, 74.8723, []],
  ['Rishikesh', 30.0869, 78.2676, []],
  ['Shimla', 31.1048, 77.1734, []],
  ['Srinagar', 34.0837, 74.7973, []],
  ['Udaipur', 24.5854, 73.7125, []],
  ['Jodhpur', 26.2389, 73.0243, []],
  ['Jaisalmer', 26.9157, 70.9083, []],
  ['Mysuru', 12.2958, 76.6394, ['Mysore']],
  ['Madurai', 9.9252, 78.1198, []],
  ['Ooty', 11.4064, 76.6932, ['Udhagamandalam']],
  ['Munnar', 10.0889, 77.0595, []],
  ['Hampi', 15.3350, 76.4600, []],
  ['Puducherry', 11.9416, 79.8083, ['Pondicherry']],
  ['Port Blair', 11.6234, 92.7265, []],
  ['Guwahati', 26.1445, 91.7362, []],
  ['Bhubaneswar', 20.2961, 85.8245, []],
  ['Lucknow', 26.8467, 80.9462, []],
  ['Indore', 22.7196, 75.8577, []],
  ['Bhopal', 23.2599, 77.4126, []],
  ['Darjeeling', 27.0410, 88.2663, []],
  ['Kodaikanal', 10.2381, 77.4892, []],
  ['Kanyakumari', 8.0883, 77.5385, ['Cape Comorin']],
  ['Tirupati', 13.6288, 79.4192, []],
  ['Mahabalipuram', 12.6208, 80.1945, ['Mamallapuram']],
  ['Dharamshala', 32.2190, 76.3234, ['McLeod Ganj', 'Mcleodganj']],
  ['Leh', 34.1526, 77.5771, ['Ladakh']],
  ['Spiti Valley', 32.2460, 78.0349, ['Spiti']],
].map(([city, lat, lng, aliases]) => ({
  label: `${city}, India`,
  city,
  country: 'India',
  lat,
  lng,
  type: 'city',
  source: 'local-india',
  aliases,
}))

const findIndianPlaces = (query) => {
  const terms = query.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
  if (!terms.length) return []

  return INDIAN_PLACES.filter((place) => {
    const searchable = [place.city, place.country, ...place.aliases].join(' ').toLocaleLowerCase()
    return terms.every((term) => searchable.includes(term))
  })
}

const mergePlaceSuggestions = (localPlaces, remotePlaces) => {
  const keys = new Set(localPlaces.map((place) => `${place.city?.toLocaleLowerCase()}|${place.country?.toLocaleLowerCase()}`))
  const coords = new Set(localPlaces.map((place) => `${place.lat.toFixed(2)}:${place.lng.toFixed(2)}`))
  const merged = [...localPlaces]
  remotePlaces.forEach((place) => {
    const key = `${place.city?.toLocaleLowerCase()}|${place.country?.toLocaleLowerCase()}`
    const coordKey = `${Number(place.lat).toFixed(2)}:${Number(place.lng).toFixed(2)}`
    if (keys.has(key) || coords.has(coordKey)) return
    keys.add(key)
    coords.add(coordKey)
    merged.push(place)
  })
  return merged
}

export default function NewTrip() {
  const { user } = useAuth()
  const { t, locale } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const initialPlace = location.state?.destinationPlace || null

  const [destinations, setDestinations] = useState(null)
  const [destinationQuery, setDestinationQuery] = useState(() => initialPlace?.label || '')
  const [destinationOpen, setDestinationOpen] = useState(false)
  const [destinationHighlighted, setDestinationHighlighted] = useState(0)
  const [placeSuggestions, setPlaceSuggestions] = useState([])
  const [placeSearchLoading, setPlaceSearchLoading] = useState(false)
  const [destinationPlace, setDestinationPlace] = useState(initialPlace)
  const [originPlace, setOriginPlace] = useState(null)
  const [originLookupState, setOriginLookupState] = useState('idle')
  const [activeStep, setActiveStep] = useState(0)
  const [budgetPreview, setBudgetPreview] = useState(null)
  const [budgetPreviewLoading, setBudgetPreviewLoading] = useState(false)
  const [budgetPreviewError, setBudgetPreviewError] = useState(null)
  const [createdTripId, setCreatedTripId] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('') // what we're doing during submit

  const [form, setForm] = useState(() => ({
    destination: params.get('destination') || '',
    originCity: user?.preferences?.homeCity || '',
    title: '',
    startDate: format(addDays(new Date(), 21), 'yyyy-MM-dd'),
    endDate: format(addDays(new Date(), 25), 'yyyy-MM-dd'),
    travelers: 2,
    budgetLevel: user?.preferences?.budgetLevel || 'mid',
    pace: user?.preferences?.travelPace || 'balanced',
    interests: user?.preferences?.interests || [],
    budgetLimit: '',
    travelStyle: '',
    notes: '',
    autoGenerate: true,
  }))

  useEffect(() => {
    destinationApi
      .list({ sort: 'name' })
      .then((d) => {
        setDestinations(d.destinations)
        const preselected = d.destinations.find((destination) => destination._id === params.get('destination'))
        if (preselected) setDestinationQuery(`${preselected.name}, ${preselected.country}`)
      })
      .catch(setError)
  }, [params])

  useEffect(() => {
    const query = destinationQuery.trim()
    if (!destinationOpen || query.length < 2 || form.destination) {
      setPlaceSuggestions([])
      setPlaceSearchLoading(false)
      return
    }

    const localPlaces = findIndianPlaces(query)
    setPlaceSuggestions(localPlaces)
    let active = true
    setPlaceSearchLoading(true)
    const timer = window.setTimeout(() => {
      externalApi.geocode(query)
        .then((results) => {
          if (active) setPlaceSuggestions(mergePlaceSuggestions(localPlaces, results))
        })
        .catch(() => {
          if (active) setPlaceSuggestions(localPlaces)
        })
        .finally(() => {
          if (active) setPlaceSearchLoading(false)
        })
    }, 350)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [destinationQuery, destinationOpen, form.destination])

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const selected = useMemo(() => destinations?.find((d) => d._id === form.destination), [destinations, form.destination])
  const destinationSuggestions = useMemo(() => {
    if (!destinations) return []
    const query = destinationQuery.trim().toLowerCase()
    const matches = query
      ? destinations.filter((d) => [d.name, d.country, d.region, d.tagline, ...(d.tags || [])]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query)))
      : destinations
    const seen = new Set()

    return matches.filter((destination) => {
      const key = [destination.name, destination.country, destination.region]
        .map((value) => value?.trim().toLocaleLowerCase() || '')
        .join('|')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).slice(0, 8)
  }, [destinations, destinationQuery])
  const locationSuggestions = useMemo(() => [
    ...destinationSuggestions.map((destination) => ({ kind: 'destination', value: destination })),
    ...placeSuggestions
      .filter((place) => !destinationSuggestions.some((destination) =>
        destination.name?.toLocaleLowerCase() === (place.city || place.label?.split(',')[0]?.trim())?.toLocaleLowerCase()
        && destination.country?.toLocaleLowerCase() === place.country?.toLocaleLowerCase()
      ))
      .map((place) => ({ kind: 'place', value: place })),
  ], [destinationSuggestions, placeSuggestions])

  const destinationCity = selected?.name || destinationPlace?.city || destinationPlace?.label?.split(',')[0] || destinationQuery.trim()
  const effectiveBudgetLevel = form.budgetLevel
  const days = Math.max(0, differenceInCalendarDays(new Date(form.endDate), new Date(form.startDate)) + 1)
  const estimateCurrency = user?.preferences?.currency || 'INR'
  const destinationCoordinates = selected?.coordinates || destinationPlace
  const routeDistanceKm = straightLineDistance(originPlace, destinationCoordinates)
  const budgetScenario = budgetPreview?.scenarios?.find((scenario) => scenario.mode === effectiveBudgetLevel)
  const budgetLines = budgetPreview?.linesByMode?.[effectiveBudgetLevel] || []
  const planningPrompt = [
    'Help me plan a practical day-by-day trip. Treat all budget figures as estimates, state assumptions, check opening hours before suggesting timed visits, and do not make bookings.',
    `Destination: ${selected ? `${selected.name}, ${selected.country}` : destinationPlace?.label || destinationQuery.trim() || 'not selected yet'}`,
    `Starting city: ${form.originCity.trim() || 'not specified'}`,
    `Dates: ${form.startDate} to ${form.endDate}`,
    `Travelers: ${form.travelers}`,
    `Budget style: ${effectiveBudgetLevel}`,
    `Currency: ${estimateCurrency}`,
    `Pace: ${form.pace}`,
    `Travel style: ${TRAVEL_STYLES[form.travelStyle]?.label || 'not selected'}`,
    `Interests: ${form.interests.length ? form.interests.join(', ') : 'open to suggestions'}`,
    `Budget ceiling: ${form.budgetLimit ? `${form.budgetLimit} ${estimateCurrency}` : 'not set'}`,
  ].join('\n')
  const chatGptUrl = `https://chatgpt.com/?q=${encodeURIComponent(planningPrompt)}`

  useEffect(() => {
    const query = form.originCity.trim()
    if (query.length < 2) {
      setOriginPlace(null)
      setOriginLookupState('idle')
      return
    }

    let active = true
    setOriginLookupState('loading')
    const timer = window.setTimeout(() => {
      externalApi.geocode(query)
        .then((results) => {
          if (!active) return
          const place = results.find((result) => coordinatesAreValid(result))
          setOriginPlace(place || null)
          setOriginLookupState(place ? 'found' : 'missing')
        })
        .catch(() => {
          if (active) {
            setOriginPlace(null)
            setOriginLookupState('error')
          }
        })
    }, 400)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [form.originCity])

  useEffect(() => {
    const hasDestination = Boolean(form.destination || coordinatesAreValid(destinationPlace))
    const travelerCount = Number(form.travelers)
    if (!hasDestination || days < 1 || days > 30 || !Number.isInteger(travelerCount) || travelerCount < 1 || travelerCount > 20) {
      setBudgetPreview(null)
      setBudgetPreviewLoading(false)
      setBudgetPreviewError(null)
      return
    }

    let active = true
    setBudgetPreviewLoading(true)
    setBudgetPreviewError(null)
    const timer = window.setTimeout(() => {
      budgetApi.preview({
        destination: form.destination || undefined,
        destinationPlace: form.destination ? undefined : destinationPlace,
        startDate: form.startDate,
        endDate: form.endDate,
        travelers: travelerCount,
        originCity: form.originCity.trim(),
        budgetLevel: effectiveBudgetLevel,
        currency: estimateCurrency,
      })
        .then((result) => {
          if (active) setBudgetPreview(result)
        })
        .catch((err) => {
          if (active) {
            setBudgetPreview(null)
            setBudgetPreviewError(err.message)
          }
        })
        .finally(() => {
          if (active) setBudgetPreviewLoading(false)
        })
    }, 300)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [
    form.destination,
    destinationPlace,
    form.startDate,
    form.endDate,
    form.travelers,
    form.originCity,
    effectiveBudgetLevel,
    estimateCurrency,
    days,
  ])

  const chooseDestination = (destination) => {
    set({ destination: destination._id })
    setDestinationPlace(null)
    setDestinationQuery(`${destination.name}, ${destination.country}`)
    setDestinationOpen(false)
  }

  const choosePlace = (place) => {
    set({ destination: '' })
    setDestinationPlace(place)
    setDestinationQuery(place.label)
    setDestinationOpen(false)
  }

  const handleDestinationKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setDestinationOpen(true)
      setDestinationHighlighted((current) => Math.min(current + 1, Math.max(0, locationSuggestions.length - 1)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setDestinationHighlighted((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && destinationOpen && locationSuggestions[destinationHighlighted]) {
      event.preventDefault()
      const suggestion = locationSuggestions[destinationHighlighted]
      if (suggestion.kind === 'destination') chooseDestination(suggestion.value)
      else choosePlace(suggestion.value)
    } else if (event.key === 'Escape') {
      setDestinationOpen(false)
    }
  }

  const toggleInterest = (i) =>
    set({ interests: form.interests.includes(i) ? form.interests.filter((x) => x !== i) : [...form.interests, i] })

  const validateStep = (step) => {
    if (step === 0) {
      if (!form.destination && !destinationPlace && !destinationQuery.trim()) return 'Pick or type a destination first'
      if (!form.originCity.trim()) return 'Enter the city this trip departs from'
    }
    if (step === 1) {
      if (days < 1) return 'The end date needs to be on or after the start date'
      if (days > 30) return 'We cap trips at 30 days - split a longer one into two'
      const travelers = Number(form.travelers)
      if (!Number.isInteger(travelers) || travelers < 1 || travelers > 20) return 'Travellers must be between 1 and 20'
    }
    if (step === 2 && form.budgetLimit !== '') {
      const limit = Number(form.budgetLimit)
      if (!Number.isFinite(limit) || limit < 0) return 'Enter a non-negative total budget or leave it blank'
    }
    return null
  }

  const goNext = () => {
    const message = validateStep(activeStep)
    if (message) {
      setError(message)
      return
    }
    setError(null)
    setActiveStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  const submit = async (e) => {
    e.preventDefault()
    if (activeStep < STEPS.length - 1) {
      goNext()
      return
    }
    if (createdTripId) {
      navigate(`/trips/${createdTripId}`, { replace: true })
      return
    }

    for (let step = 0; step < STEPS.length - 1; step += 1) {
      const message = validateStep(step)
      if (message) {
        setActiveStep(step)
        setError(message)
        return
      }
    }

    setBusy(true)
    setError(null)
    let trip
    try {
      setStage('Saving your trip…')
      trip = await tripApi.create({
        destination: form.destination || undefined,
        destinationName: !form.destination ? destinationQuery.trim() : undefined,
        destinationPlace: !form.destination ? destinationPlace : undefined,
        originCity: form.originCity.trim() || undefined,
        title: form.title.trim() || undefined,
        startDate: form.startDate,
        endDate: form.endDate,
        travelers: Number(form.travelers),
        budgetLevel: effectiveBudgetLevel,
        pace: form.pace,
        interests: form.interests,
        travelStyle: form.travelStyle || undefined,
        notes: form.notes.trim() || undefined,
      })
      setCreatedTripId(trip._id)

      const workflowErrors = []
      if (form.autoGenerate) {
        setStage('Packing your days…')
        try {
          await itineraryApi.generate(trip._id)
        } catch (err) {
          workflowErrors.push(`Itinerary: ${err.message}`)
        }
      }

      try {
        setStage('Adding up the costs…')
        await budgetApi.estimate(trip._id, {
          budgetLevel: effectiveBudgetLevel,
          currency: estimateCurrency,
          ...(form.budgetLimit !== '' ? { limit: Number(form.budgetLimit) } : {}),
        })
      } catch (err) {
        workflowErrors.push(`Budget: ${err.message}`)
      }

      if (workflowErrors.length) {
        setError(`Trip saved, but planning could not finish. ${workflowErrors.join(' ')}`)
        setBusy(false)
        setStage('')
        return
      }

      navigate(`/trips/${trip._id}`, { replace: true })
    } catch (err) {
      setError(trip ? `Trip saved, but planning could not finish: ${err.message}` : err.message)
      setBusy(false)
      setStage('')
    }
  }

  if (!destinations && !error) return <Spinner label="Loading destinations…" />

  return (
    <div className="trip-planner-page mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="trip-planner-heading">
        <PageHeader eyebrow="New trip" title="Plan a trip that fits you">
          Work through a few simple steps. Your budget is based on the destination cost model and updates as your trip changes.
        </PageHeader>
      </div>

      <div className="trip-planner-layout">
        <form onSubmit={submit} className="trip-planner-form">
          <ol className="trip-wizard-progress" aria-label={t('Trip planning steps')}>
            {STEPS.map((item, index) => (
              <li key={item.title}>
                <button
                  type="button"
                  className={clsx('trip-wizard-progress__step', index === activeStep && 'is-active', index < activeStep && 'is-complete')}
                  aria-current={index === activeStep ? 'step' : undefined}
                  disabled={index > activeStep || busy}
                  onClick={() => {
                    setActiveStep(index)
                    setError(null)
                  }}
                >
                  <span className="trip-wizard-progress__number">{index < activeStep ? <Check size={14} /> : index + 1}</span>
                  <span className="trip-wizard-progress__copy">
                    <strong>{t(item.title)}</strong>
                    <small>{t(item.description)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <ErrorBox error={error} className="mb-5" />

          {activeStep === 0 && (
            <section className="trip-wizard-step">
              <div className="trip-wizard-step__heading">
                <p className="eyebrow">{t('Step 1 of 5')}</p>
                <h2>{t('Where are you headed?')}</h2>
                <p>{t('Choose a destination and tell us where your journey starts.')}</p>
              </div>

              <div className="trip-wizard-fields">
                <div>
                  <label className="label" htmlFor="originCity">{t('Starting city')}</label>
                  <input
                    id="originCity"
                    className="input"
                    maxLength={100}
                    value={form.originCity}
                    onChange={(e) => set({ originCity: e.target.value })}
                    placeholder={t('Your home city or departure city')}
                    required
                  />
                  <p className="mt-1.5 text-xs text-stone">{t('Defaults to your profile home city. Used to estimate route costs when supported.')}</p>
                </div>

                <div>
                  <label className="label" htmlFor="destination">{t('Destination')}</label>
                  <div className="relative">
                    <input
                      id="destination"
                      className="input"
                      value={destinationQuery}
                      placeholder={t('Search a city, landmark or address...')}
                      autoComplete="off"
                      role="combobox"
                      aria-expanded={destinationOpen}
                      aria-controls="destination-suggestions"
                      aria-autocomplete="list"
                      aria-busy={placeSearchLoading}
                      aria-activedescendant={destinationOpen && locationSuggestions[destinationHighlighted]
                        ? `destination-suggestion-${destinationHighlighted}`
                        : undefined}
                      onFocus={() => setDestinationOpen(true)}
                      onChange={(e) => {
                        setDestinationQuery(e.target.value)
                        set({ destination: '' })
                        setDestinationPlace(null)
                        setPlaceSuggestions([])
                        setDestinationHighlighted(0)
                        setDestinationOpen(true)
                      }}
                      onKeyDown={handleDestinationKeyDown}
                      onBlur={() => window.setTimeout(() => setDestinationOpen(false), 100)}
                    />
                    {destinationOpen && (locationSuggestions.length > 0 || placeSearchLoading) && (
                      <div
                        id="destination-suggestions"
                        role="listbox"
                        className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-sand bg-white p-1 shadow-soft"
                      >
                        {locationSuggestions.map(({ kind, value }, index) => (
                          <button
                            type="button"
                            role="option"
                            id={`destination-suggestion-${index}`}
                            aria-selected={destinationHighlighted === index}
                            key={kind === 'destination' ? `destination-${value._id}` : `place-${value.lat}-${value.lng}-${value.label}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setDestinationHighlighted(index)}
                            onClick={() => kind === 'destination' ? chooseDestination(value) : choosePlace(value)}
                            className={clsx(
                              'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left',
                              destinationHighlighted === index ? 'bg-cream' : 'hover:bg-cream/70'
                            )}
                          >
                            <span>
                              <span className="block text-sm font-medium">
                                {kind === 'destination' ? `${value.name}, ${value.country}` : value.label}
                              </span>
                              <span className="block text-xs text-stone">
                                {kind === 'destination'
                                  ? `${value.region} · ${value.tagline || value.tags?.slice(0, 3).join(' · ')}`
                                  : `${t('Place')} · ${value.country || t(value.type) || t('Worldwide')}`}
                              </span>
                            </span>
                          </button>
                        ))}
                        {placeSearchLoading && (
                          <p role="status" className="px-3 py-2 text-sm text-stone">{t('Searching locations around the world...')}</p>
                        )}
                      </div>
                    )}
                    {destinationOpen && destinationQuery.trim().length >= 2 && locationSuggestions.length === 0 && !placeSearchLoading && (
                      <div className="absolute z-20 mt-1 w-full rounded-xl border border-sand bg-white px-3 py-2.5 text-sm text-stone shadow-soft">
                        {t('No location results found. Try a nearby city, landmark, or address.')}
                      </div>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-stone">{t('Choose a featured destination or search for a city, landmark or address.')}</p>
                </div>
              </div>

              {selected && (
                <div className="trip-selected-destination">
                  <img
                    src={getDestinationImage(selected)}
                    alt={`${selected.name}, ${selected.country}`}
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = getDestinationFallback(selected)
                    }}
                  />
                  <div>
                    <strong>{selected.name}, {selected.country}</strong>
                    <p>{selected.tagline || selected.tags?.slice(0, 4).join(' · ')}</p>
                  </div>
                </div>
              )}
              {destinationPlace && (
                <div className="trip-selected-destination trip-selected-destination--custom">
                  <MapPin size={19} aria-hidden="true" />
                  <div>
                    <strong>{destinationPlace.label}</strong>
                    <p>{t('Custom location')} · {destinationPlace.country || t('Worldwide')}</p>
                  </div>
                </div>
              )}

              <p className="trip-info-note">
                <Info size={16} />
                <span>{t('Each trip currently supports one destination. To plan a multi-stop journey, create a trip for each destination.')}</span>
              </p>
            </section>
          )}

          {activeStep === 1 && (
            <section className="trip-wizard-step">
              <div className="trip-wizard-step__heading">
                <p className="eyebrow">{t('Step 2 of 5')}</p>
                <h2>{t('When are you travelling?')}</h2>
                <p>{t('We use your dates and group size to calculate nights, person-days and shared transport.')}</p>
              </div>
              <div className="trip-wizard-fields trip-wizard-fields--three">
                <div>
                  <label className="label" htmlFor="startDate">{t('Departure')}</label>
                  <input id="startDate" type="date" className="input" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} required />
                </div>
                <div>
                  <label className="label" htmlFor="endDate">{t('Return')}</label>
                  <input id="endDate" type="date" className="input" min={form.startDate} value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} required />
                </div>
                <div>
                  <label className="label" htmlFor="travelers">{t('Travellers')}</label>
                  <input id="travelers" type="number" min={1} max={20} step={1} className="input" value={form.travelers} onChange={(e) => set({ travelers: e.target.value })} required />
                </div>
              </div>
              <div className="trip-duration-summary">
                <CalendarDays size={18} />
                <strong>{days > 0 ? t(days > 1 ? '{count} days' : '{count} day', { count: days }) : t('Choose valid dates')}</strong>
                <span>·</span>
                <span>{Math.max(0, days - 1)} {t('nights')}</span>
                <span>·</span>
                <span>{Number(form.travelers) || 0} {t('travellers')}</span>
              </div>
            </section>
          )}

          {activeStep === 2 && (
            <section className="trip-wizard-step">
              <div className="trip-wizard-step__heading">
                <p className="eyebrow">{t('Step 3 of 5')}</p>
                <h2>{t('Choose your budget style')}</h2>
                <p>{t('The estimate uses the destination cost model, room nights, person-days and route data where available.')}</p>
              </div>

              <div className="trip-budget-modes">
                {Object.entries(BUDGET_LABEL).map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    className={clsx('trip-budget-mode', effectiveBudgetLevel === key && 'is-selected')}
                    aria-pressed={effectiveBudgetLevel === key}
                    onClick={() => set({ budgetLevel: key })}
                  >
                    <span>{t(label)}</span>
                    <small>{t(key === 'budget' ? 'Essentials first' : key === 'mid' ? 'A balanced mix' : 'More comfort and flexibility')}</small>
                    {effectiveBudgetLevel === key && <Check size={16} aria-hidden="true" />}
                  </button>
                ))}
              </div>

              <div className="trip-budget-ceiling">
                <label className="label" htmlFor="budgetLimit">{t('Total trip budget')} <span className="font-normal text-stone">{t('(optional ceiling)')}</span></label>
                <div className="trip-budget-ceiling__input">
                  <input
                    id="budgetLimit"
                    type="number"
                    min="0"
                    step="100"
                    className="input"
                    value={form.budgetLimit}
                    onChange={(e) => set({ budgetLimit: e.target.value })}
                    placeholder={t('Set a spending limit')}
                  />
                  <span>{estimateCurrency}</span>
                </div>
                <p className="mt-1 text-xs text-stone">{t('The trip total and per-person amount update from your selections. This optional amount is saved as your budget limit.')}</p>
              </div>

              {budgetPreviewLoading && <p className="trip-budget-loading" role="status">{t('Calculating a destination-based estimate…')}</p>}
              <ErrorBox error={budgetPreviewError} className="mt-4" />
              {budgetScenario && (
                <div className="trip-budget-preview" aria-live="polite">
                  <div className="trip-budget-preview__summary">
                    <div>
                      <span>{t('Typical total')}</span>
                      <strong>{money(budgetScenario.typical.total, estimateCurrency, locale)}</strong>
                      <small>{money(budgetScenario.typical.perPerson, estimateCurrency, locale)} {t('per person')}</small>
                    </div>
                    <div className="trip-budget-preview__ranges">
                      {['low', 'typical', 'high'].map((range) => (
                        <div key={range}>
                          <span>{t(range === 'typical' ? 'Typical' : range === 'low' ? 'Low' : 'High')}</span>
                          <strong>{money(budgetScenario[range].total, estimateCurrency, locale)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="trip-budget-lines">
                    {budgetLines.map((line) => (
                      <div className="trip-budget-line" key={line.category}>
                        <div>
                          <strong>{t(BUDGET_CATEGORY_LABELS[line.category] || line.category)}</strong>
                          <span>{t(line.label)}</span>
                          <small>
                            {t(line.priceSource || line.details?.[0]?.source || 'Estimated from destination data')} · {t('Confidence')}: {t(line.confidence || 'low')} · {line.priceDate
                              ? new Date(line.priceDate).toLocaleDateString(locale)
                              : t('No dated quote')}
                            {line.isEstimate && ` · ${t('Estimate; verify before booking')}`}
                          </small>
                        </div>
                        <strong>{money(line.amount, estimateCurrency, locale)}</strong>
                      </div>
                    ))}
                  </div>
                  <p className="trip-budget-preview__footnote">
                    {t('Includes a one-time 10% contingency after category costs. Activities are added after the itinerary is generated; admission prices may be unverified.')}
                  </p>
                </div>
              )}
              {!budgetPreviewLoading && !budgetPreview && !budgetPreviewError && (
                <p className="trip-info-note"><Info size={16} /><span>{t('Select a destination with a location result to see the estimate and its assumptions.')}</span></p>
              )}
            </section>
          )}

          {activeStep === 3 && (
            <section className="trip-wizard-step">
              <div className="trip-wizard-step__heading">
                <p className="eyebrow">{t('Step 4 of 5')}</p>
                <h2>{t('What makes a good trip for you?')}</h2>
                <p>{t('Your preferences shape the itinerary suggestions. You can edit every activity later.')}</p>
              </div>

              <div className="trip-wizard-fields">
                <div>
                  <label className="label" htmlFor="travelStyle">{t('Travel style')}</label>
                  <select
                    id="travelStyle"
                    className="input"
                    value={form.travelStyle}
                    onChange={(e) => {
                      const travelStyle = e.target.value
                      set({
                        travelStyle,
                        interests: travelStyle ? TRAVEL_STYLES[travelStyle].interests : form.interests,
                      })
                    }}
                  >
                    <option value="">{t('Choose a travel style…')}</option>
                    {Object.entries(TRAVEL_STYLES).map(([key, style]) => (
                      <option key={key} value={key}>{t(style.label)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <p className="label">{t('Daily pace')}</p>
                  <div className="space-y-2">
                    {Object.entries(PACE_LABEL).map(([key, label]) => (
                      <OptionRow key={key} on={form.pace === key} onClick={() => set({ pace: key })} label={t(label)} hint={t(PACE_HELP[key])} />
                    ))}
                  </div>
                </div>
              </div>

              <div className="trip-interests">
                <p className="label">{t('What matters on this trip?')}</p>
                <div className="flex flex-wrap gap-2">
                  {INTERESTS.map((interest) => (
                    <button
                      type="button"
                      key={interest}
                      aria-pressed={form.interests.includes(interest)}
                      onClick={() => toggleInterest(interest)}
                      className={form.interests.includes(interest) ? 'chip-on' : 'chip-idle'}
                    >
                      {t(interest)}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-stone">{t('Prefilled from your profile. Change them just for this trip.')}</p>
              </div>
            </section>
          )}

          {activeStep === 4 && (
            <section className="trip-wizard-step">
              <div className="trip-wizard-step__heading">
                <p className="eyebrow">{t('Step 5 of 5')}</p>
                <h2>{t('Review your trip')}</h2>
                <p>{t('Confirm the details before saving your trip and creating its budget.')}</p>
              </div>

              <div className="trip-wizard-fields">
                <div>
                  <label className="label" htmlFor="title">{t('Trip name')} <span className="font-normal text-stone">{t('(optional)')}</span></label>
                  <input id="title" className="input" maxLength={80} placeholder={selected ? t('e.g. {destination} with Sam', { destination: selected.name }) : t('e.g. Autumn escape')} value={form.title} onChange={(e) => set({ title: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="notes">{t('Notes')} <span className="font-normal text-stone">{t('(optional)')}</span></label>
                  <input id="notes" className="input" maxLength={2000} placeholder={t('Anything the itinerary should know?')} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
                </div>
              </div>

              <div className="trip-review-summary">
                <div><MapPin size={17} /><span><strong>{form.originCity || t('Starting city')}</strong><small>{t('to')} {destinationCity || t('Destination')}</small></span></div>
                <div><CalendarDays size={17} /><span><strong>{format(new Date(`${form.startDate}T00:00:00`), 'd MMM yyyy')} – {format(new Date(`${form.endDate}T00:00:00`), 'd MMM yyyy')}</strong><small>{days} {t(days === 1 ? 'day' : 'days')} · {Math.max(0, days - 1)} {t('nights')}</small></span></div>
                <div><Users size={17} /><span><strong>{form.travelers} {t('travellers')}</strong><small>{t(BUDGET_LABEL[effectiveBudgetLevel])} · {t(PACE_LABEL[form.pace])}</small></span></div>
              </div>

              <TripRouteMap
                origin={originPlace}
                destination={destinationCoordinates}
                originLabel={form.originCity.trim()}
                destinationLabel={destinationCity}
                distanceKm={routeDistanceKm}
                lookupState={originLookupState}
                t={t}
              />

              <p className="trip-info-note">
                <Info size={16} />
                <span>{t('The itinerary uses activity data and estimated travel times. Live opening hours and hotel availability are not in the catalogue; confirm them directly before visiting or booking.')}</span>
              </p>

              <label className="trip-generate-toggle">
                <input type="checkbox" checked={form.autoGenerate} onChange={(e) => set({ autoGenerate: e.target.checked })} />
                <span>
                  <strong>{t('Generate a draft itinerary now')}</strong>
                  <small>{t('Uses the existing destination activity catalogue. You can edit or regenerate the days later.')}</small>
                </span>
              </label>

              <div className="trip-chatgpt-link">
                <a href={chatGptUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                  <ExternalLink size={16} /> {t('Plan with ChatGPT')}
                </a>
                <p>{t('Opens ChatGPT with your trip details only when you click.')}</p>
              </div>
            </section>
          )}

          <div className="trip-wizard-actions">
            <button type="button" onClick={() => navigate(-1)} className="btn-ghost">{t('Cancel')}</button>
            <div className="trip-wizard-actions__right">
              {activeStep > 0 && (
                <button
                  type="button"
                onClick={(event) => {
                  event.preventDefault()
                    setActiveStep((current) => Math.max(0, current - 1))
                    setError(null)
                  }}
                  disabled={busy}
                  className="btn-secondary"
                >
                  <ArrowLeft size={16} /> {t('Back')}
                </button>
              )}
              {stage && <span role="status" className="text-sm text-stone animate-pulse">{t(stage)}</span>}
              {createdTripId ? (
                <button type="button" onClick={() => navigate(`/trips/${createdTripId}`, { replace: true })} className="btn-primary">
                  {t('Continue to saved trip')} <ArrowRight size={16} />
                </button>
              ) : activeStep < STEPS.length - 1 ? (
                <button type="button" onClick={(event) => {
                  event.preventDefault()
                  goNext()
                }} className="btn-primary">
                  {t('Continue')} <ArrowRight size={16} />
                </button>
              ) : (
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? t('Working…') : t('Create trip')} <Check size={16} />
                </button>
              )}
            </div>
          </div>
        </form>

        <aside className="trip-planner-aside">
          <section className="trip-preview-card">
            <p className="eyebrow">{t('Your trip, taking shape')}</p>
            <h2>{selected?.name || destinationPlace?.city || t('A journey of your own')}</h2>
            <p className="trip-preview-card__location">
              <MapPin size={14} />
              {selected ? `${selected.country} · ${selected.region}` : destinationPlace?.country || t('Choose a destination to begin')}
            </p>

            {selected ? (
              <img
                className="trip-preview-card__image"
                src={getDestinationImage(selected)}
                alt={`${selected.name}, ${selected.country}`}
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.src = getDestinationFallback(selected)
                }}
              />
            ) : (
              <div className="trip-preview-card__image trip-preview-card__empty">
                <Compass size={28} />
                <span>{t('The world is open')}</span>
              </div>
            )}

            <div className="trip-preview-card__stats">
              <div><CalendarDays size={15} /><span><strong>{days || '—'}</strong>{t(days === 1 ? 'day' : 'days')}</span></div>
              <div><Users size={15} /><span><strong>{form.travelers || '—'}</strong>{t('travellers')}</span></div>
            </div>

            <div className="trip-preview-card__budget">
              <span>{t('Typical estimate · {style}', { style: t(BUDGET_LABEL[effectiveBudgetLevel]) })}</span>
              <strong>{budgetScenario ? money(budgetScenario.typical.total, estimateCurrency, locale) : budgetPreviewLoading ? t('Calculating…') : '—'}</strong>
              <small>{budgetScenario ? `${money(budgetScenario.typical.perPerson, estimateCurrency, locale)} ${t('per person')}` : t('Select a destination to calculate')}</small>
            </div>
            {routeDistanceKm != null && (
              <p className="trip-route-distance"><Route size={14} /> {Math.round(routeDistanceKm).toLocaleString(locale)} km {t('straight-line estimate')}</p>
            )}
            <p className="trip-preview-card__note">{t('Budget is sourced from the destination cost model. Planned activity costs are added only when activities are available.')}</p>
          </section>

          <div className="trip-planner-aside__note">
            <Sparkles size={16} />
            <p>{t('Your draft stays editable. Adjust the dates, pace, activities and costs any time.')}</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function OptionRow({ on, onClick, label, hint, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition',
        on ? 'border-ink bg-ink text-paper' : 'border-sand bg-white/60 hover:border-ink/40',
        disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className={clsx('block text-xs', on ? 'text-paper/70' : 'text-stone')}>{hint}</span>}
      </span>
      {on && <Check size={16} />}
    </button>
  )
}

function TripRouteMap({ origin, destination, originLabel, destinationLabel, distanceKm, lookupState, t }) {
  const canMap = coordinatesAreValid(origin) && coordinatesAreValid(destination)
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originLabel)}&destination=${encodeURIComponent(destinationLabel)}`

  if (!canMap) {
    return (
      <div className="trip-route-map">
        <div className="trip-route-map__heading"><strong><Route size={16} /> {t('Route preview')}</strong></div>
        <div className="trip-route-map__empty">
          <Plane size={22} />
          <p>{t(lookupState === 'loading' ? 'Locating your starting city…' : lookupState === 'error' || lookupState === 'missing' ? 'We could not map the starting city. Directions are still available by name.' : 'Choose a destination and starting city to see the route map.')}</p>
        </div>
        <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="trip-route-map__directions">
          {t('Open directions')} <ExternalLink size={14} />
        </a>
      </div>
    )
  }

  const latitudes = [Number(origin.lat), Number(destination.lat)]
  const longitudes = [Number(origin.lng), Number(destination.lng)]
  const latSpan = Math.max(0.02, Math.max(...latitudes) - Math.min(...latitudes))
  const lngSpan = Math.max(0.02, Math.max(...longitudes) - Math.min(...longitudes))
  const paddingLat = latSpan * 0.22
  const paddingLng = lngSpan * 0.22
  const bbox = [
    Math.min(...longitudes) - paddingLng,
    Math.max(-85, Math.min(...latitudes) - paddingLat),
    Math.max(...longitudes) + paddingLng,
    Math.min(85, Math.max(...latitudes) + paddingLat),
  ].join(',')
  const project = (point) => ({
    x: 12 + ((Number(point.lng) - (Math.min(...longitudes) - paddingLng)) / (lngSpan + paddingLng * 2)) * 76,
    y: 12 + ((Math.max(...latitudes) + paddingLat - Number(point.lat)) / (latSpan + paddingLat * 2)) * 76,
  })
  const start = project(origin)
  const end = project(destination)
  const markerLink = (point) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${point.lat},${point.lng}`)}`
  const midpointY = Math.max(8, (start.y + end.y) / 2 - 16)

  return (
    <div className="trip-route-map">
      <div className="trip-route-map__heading">
        <strong><Route size={16} /> {t('Route preview')}</strong>
        {distanceKm != null && <span>{Math.round(distanceKm).toLocaleString()} km {t('straight-line estimate')}</span>}
      </div>
      <div className="trip-route-map__canvas">
        <iframe
          title={t('Interactive OpenStreetMap route area')}
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${destination.lat}%2C${destination.lng}`}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        <svg className="trip-route-map__overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M ${start.x} ${start.y} Q 50 ${midpointY} ${end.x} ${end.y}`} />
        </svg>
        <a className="trip-route-map__pin trip-route-map__pin--origin" href={markerLink(origin)} target="_blank" rel="noopener noreferrer" style={{ left: `${start.x}%`, top: `${start.y}%` }} aria-label={t('Open starting city on map')}>
          <span>A</span>
        </a>
        <a className="trip-route-map__pin trip-route-map__pin--destination" href={markerLink(destination)} target="_blank" rel="noopener noreferrer" style={{ left: `${end.x}%`, top: `${end.y}%` }} aria-label={t('Open destination on map')}>
          <span>B</span>
        </a>
      </div>
      <div className="trip-route-map__footer">
        <p>{t('The line is illustrative, not a road route. Open directions for current travel options.')}</p>
        <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="trip-route-map__directions">
          {t('Open directions')} <ExternalLink size={14} />
        </a>
      </div>
    </div>
  )
}
