import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ArrowLeft, BedDouble, CalendarDays, Download, ExternalLink, MapPin, MessageSquare, Navigation, Pencil, Plane, Share2, Trash2, Users, Wallet, SearchCheck, PiggyBank, Save, X } from 'lucide-react'
import clsx from 'clsx'
import { budgetApi, tripApi } from '../../services/api'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import ItineraryView from './ItineraryView'
import BudgetPanel from './BudgetPanel'
import TripOverview from './TripOverview'
import OfflinePackPanel from './OfflinePackPanel'
import { tripCountdown } from './TripCard'
import { BUDGET_LABEL, ErrorBox, formatDate, money, PACE_LABEL, Spinner } from '../ui'
import { getDestinationFallback, getDestinationImage } from '../../services/travelImages'

const TABS = [
  ['itinerary', 'Itinerary'],
  ['budget', 'Budget'],
  ['overview', 'Overview'],
]

const STATUSES = ['planning', 'booked', 'completed', 'cancelled']

const travelLinks = (trip, destination, origin) => {
  const from = origin || 'Your city'
  const to = [destination.name, destination.country].filter(Boolean).join(', ')
  const start = format(new Date(trip.startDate), 'yyyy-MM-dd')
  const end = format(new Date(trip.endDate), 'yyyy-MM-dd')
  const travellers = Number(trip.travelers) || 1
  const { lat, lng } = destination.coordinates || {}
  const hasCoordinates = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)
  const localTransportQuery = hasCoordinates
    ? `public transport near ${lat},${lng}`
    : `public transport in ${to}`

  return {
    googleFlights: `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${from} to ${to} from ${start} to ${end} for ${travellers} travelers`)}`,
    booking: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(to)}&checkin=${start}&checkout=${end}&group_adults=${travellers}&no_rooms=${Math.max(1, Math.ceil(travellers / 2))}`,
    transport: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(localTransportQuery)}`,
  }
}

export default function TripDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, locale } = useLanguage()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'itinerary'

  const [data, setData] = useState(null)
  const [insights, setInsights] = useState([])
  const [error, setError] = useState(null)
  const [budgetError, setBudgetError] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState(null)
  const [savingTrip, setSavingTrip] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [actionNotice, setActionNotice] = useState('')

  const load = useCallback(() => {
    tripApi.get(id).then(setData).catch(setError)
  }, [id])
  useEffect(load, [load])

  const setTab = (t) => setParams(t === 'itinerary' ? {} : { tab: t }, { replace: true })

  const onItineraryChange = (itinerary) => setData((d) => ({ ...d, itinerary }))
  const onBudgetChange = ({ budget, insights: tips }) => {
    setData((d) => ({ ...d, budget }))
    setInsights(tips || [])
    setBudgetError(null)
  }
  const budgetId = data?.budget?._id

  useEffect(() => {
    if (tab !== 'budget' || !budgetId) return undefined

    let active = true
    budgetApi.get(id)
      .then(({ budget: refreshedBudget, insights: refreshedInsights }) => {
        if (!active) return
        setData((current) => ({ ...current, budget: refreshedBudget }))
        setInsights(refreshedInsights || [])
        setBudgetError(null)
      })
      .catch((err) => {
        if (active) setBudgetError(err.message)
      })

    return () => {
      active = false
    }
  }, [tab, id, data?.trip?._id, budgetId])

  const updateStatus = async (status) => {
    setActionError(null)
    try {
      await tripApi.update(id, { status })
      setData(await tripApi.get(id))
    } catch (err) {
      setActionError(err.message)
    }
  }

  const remove = async () => {
    setActionError(null)
    try {
      await tripApi.remove(id)
      navigate('/trips', { replace: true })
    } catch (err) {
      setActionError(err.message)
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <ErrorBox error={error} />
        <Link to="/trips" className="btn-secondary mt-4"><ArrowLeft size={14} /> {t('Back to trips')}</Link>
      </div>
    )
  }
  if (!data) return <Spinner label="Opening your trip…" />

  const { trip, itinerary, budget } = data
  const d = trip.destination || { name: t('Unknown destination'), country: '' }
  const profileOrigin = [user?.preferences?.homeCity?.trim(), user?.preferences?.homeCountry?.trim()]
    .filter(Boolean)
    .join(', ')
  const originCity = profileOrigin || trip.originCity || ''
  const bookingLinks = travelLinks(trip, d, originCity)
  const countryImage = getDestinationImage(d, trip.coverImage)
  const beginEditing = () => {
    setActionError(null)
    setActionNotice('')
    setEditForm({
      title: trip.title || '',
      startDate: String(trip.startDate).slice(0, 10),
      endDate: String(trip.endDate).slice(0, 10),
      travelers: String(trip.travelers || 1),
      budgetLevel: trip.budgetLevel || 'mid',
      pace: trip.pace || 'balanced',
      originCity: trip.originCity || user?.preferences?.homeCity || '',
      notes: trip.notes || '',
    })
    setEditing(true)
  }

  const saveTripDetails = async (event) => {
    event.preventDefault()
    if (savingTrip || !event.currentTarget.reportValidity()) return
    setSavingTrip(true)
    setActionError(null)
    setActionNotice('')
    try {
      const result = await tripApi.update(id, {
        ...editForm,
        travelers: Number(editForm.travelers),
      })
      setData(await tripApi.get(id))
      setEditing(false)
      setActionNotice(result.staleItinerary
        ? t('Trip details updated. Review or regenerate the itinerary for the new dates.')
        : t('Trip details updated.'))
    } catch (err) {
      setActionError(err.message)
    } finally {
      setSavingTrip(false)
    }
  }

  const itineraryText = () => {
    const destinationName = [d.name, d.country].filter(Boolean).join(', ')
    const lines = [
      trip.title,
      destinationName,
      `${formatDate(trip.startDate, 'EEE d MMM yyyy', locale)} – ${formatDate(trip.endDate, 'EEE d MMM yyyy', locale)} · ${trip.days} ${t('days')}`,
      `${trip.travelers} ${t(trip.travelers > 1 ? 'travellers' : 'traveller')}`,
      budget?.total != null ? `${t('Estimated budget')}: ${money(budget.total, budget.currency, locale)}` : t('Budget not estimated'),
    ]

    if (!itinerary?.days?.length) {
      lines.push('', t('No itinerary has been generated yet.'))
      return lines.join('\n')
    }

    itinerary.days.forEach((day) => {
      lines.push('', `${t('Day {day}', { day: day.dayNumber })} · ${formatDate(day.date, 'EEEE d MMM', locale)}`)
      day.slots.forEach((slot) => {
        if (!slot.activity) return
        lines.push(`${slot.startTime || ''} ${slot.activity.name}`.trim())
        if (slot.activity.description) lines.push(`  ${slot.activity.description}`)
      })
    })
    return lines.join('\n')
  }

  const downloadItinerary = () => {
    const fileName = trip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip-itinerary'
    const fileUrl = URL.createObjectURL(new Blob([itineraryText()], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = fileUrl
    link.download = `${fileName}.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000)
    setActionNotice(t('Itinerary downloaded.'))
  }

  const shareItinerary = async () => {
    setActionError(null)
    setActionNotice('')
    try {
      const text = itineraryText()
      if (navigator.share) {
        await navigator.share({ title: trip.title, text })
        return
      }
      if (!navigator.clipboard?.writeText) throw new Error(t('Sharing is not available in this browser'))
      await navigator.clipboard.writeText(text)
      setActionNotice(t('Itinerary copied to clipboard.'))
    } catch (err) {
      if (err.name !== 'AbortError') setActionError(err.message)
    }
  }

  return (
    <div>
      {/* header */}
      <div className="relative overflow-hidden border-b border-sand/60 bg-cream/50">
        <img
          src={countryImage}
          alt=""
          onError={(event) => {
            event.currentTarget.onerror = null
            event.currentTarget.src = getDestinationFallback(d)
          }}
          className="absolute inset-0 h-full w-full object-cover opacity-20"
          aria-hidden
        />
        <div className="absolute inset-0 bg-gradient-to-b from-paper/40 to-paper" />
        <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6">
          <Link to="/trips" className="mb-4 inline-flex items-center gap-1 text-sm text-soot hover:text-ink">
            <ArrowLeft size={14} /> {t('My trips')}
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-1 text-sm text-soot">
                <MapPin size={14} />
                {d.slug
                  ? <Link to={`/explore/${d.slug}`} className="hover:underline">{d.name}, {d.country}</Link>
                  : <span>{d.name}</span>}
                <span className="mx-1">·</span> {tripCountdown(trip, t)}
              </p>
              <h1 className="mt-1 text-4xl font-semibold sm:text-5xl">{trip.title}</h1>
              {!trip.destination && (
                <p className="mt-2 text-sm text-clay-700">
                  {t('The saved destination is no longer available; some itinerary activities and booking options may be missing.')}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soot">
                <span className="flex items-center gap-1.5">
                  <CalendarDays size={14} /> {formatDate(trip.startDate, 'EEE d MMM', locale)} – {formatDate(trip.endDate, 'EEE d MMM yyyy', locale)}
                  <span className="text-stone">({t('{count} days', { count: trip.days })})</span>
                </span>
                <span className="flex items-center gap-1.5"><Users size={14} /> {trip.travelers} {t(trip.travelers > 1 ? 'travellers' : 'traveller')}</span>
                {originCity && <span className="flex items-center gap-1.5"><Plane size={14} /> {t('Flights from {city}', { city: originCity })}</span>}
                <span>{t(BUDGET_LABEL[trip.budgetLevel])} · {t(PACE_LABEL[trip.pace])} {t('pace')}</span>
              </div>
              {trip.notes && <p className="mt-3 max-w-xl text-sm italic text-soot">"{trip.notes}"</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={beginEditing} className="btn-secondary !px-2.5 !py-1.5">
                <Pencil size={14} /> {t('Edit trip')}
              </button>
              <select value={trip.status} onChange={(e) => updateStatus(e.target.value)} className="input !w-auto !py-1.5 capitalize">
                {STATUSES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
              </select>
              {confirmDelete ? (
                <div className="flex items-center gap-1 rounded-full border border-clay-200 bg-clay-50 px-2 py-1 text-xs">
                  <span className="text-clay-700">{t('Delete this trip?')}</span>
                  <button onClick={remove} className="font-semibold text-clay-600 hover:underline">{t('Yes')}</button>
                  <button onClick={() => setConfirmDelete(false)} className="text-soot hover:underline">{t('No')}</button>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(true)} className="btn-danger !px-2.5" title={t('Delete trip')}><Trash2 size={16} /></button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={downloadItinerary} className="btn-primary">
              <Download size={15} /> {t('Download itinerary')}
            </button>
            <button type="button" onClick={shareItinerary} className="btn-secondary !bg-white/80">
              <Share2 size={15} /> {t('Share itinerary')}
            </button>
            <Link to={`/chat?trip=${trip._id}`} className="btn-secondary !bg-white/80">
              <MessageSquare size={15} /> {t('Group chat')}
            </Link>
            <Link to={`/trips/${trip._id}/split`} className="btn-secondary !bg-white/80">
              <Wallet size={15} /> {t('Split costs')}
            </Link>
            <Link to={`/trips/${trip._id}/prices`} className="btn-secondary !bg-white/80">
              <SearchCheck size={15} /> {t('Price watch')}
            </Link>
            <Link to={`/trips/${trip._id}/savings`} className="btn-secondary !bg-white/80">
              <PiggyBank size={15} /> {t('Savings plan')}
            </Link>
            {trip.destination && (
              <>
                <a href={bookingLinks.googleFlights} target="_blank" rel="noopener noreferrer" className="btn-secondary !bg-white/80">
                  <Plane size={15} /> {t('Find flights')} <ExternalLink size={12} />
                </a>
                <a href={bookingLinks.booking} target="_blank" rel="noopener noreferrer" className="btn-secondary !bg-white/80">
                  <BedDouble size={15} /> {t('Find hotels')} <ExternalLink size={12} />
                </a>
                <a href={bookingLinks.transport} target="_blank" rel="noopener noreferrer" className="btn-secondary !bg-white/80">
                  <Navigation size={15} /> {t('Local transport')} <ExternalLink size={12} />
                </a>
              </>
            )}
          </div>

          <nav className="mt-6 flex gap-1">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={clsx(
                  'rounded-full px-4 py-1.5 text-sm transition',
                  tab === key ? 'bg-ink text-paper' : 'text-soot hover:bg-cream hover:text-ink'
                )}
              >
                {t(label)}
                {key === 'itinerary' && !itinerary && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-clay-400 align-middle" />}
                {key === 'budget' && !budget && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-clay-400 align-middle" />}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {actionError && !editing && <ErrorBox error={actionError} className="mx-auto mt-4 max-w-6xl px-4 sm:px-6" />}
      {actionNotice && <p className="mx-auto mt-3 max-w-6xl px-4 text-sm text-moss-700 sm:px-6" role="status">{actionNotice}</p>}

      {editing && editForm && (
        <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6" aria-labelledby="edit-trip-heading">
          <form onSubmit={saveTripDetails} className="card space-y-5 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">{t('Trip settings')}</p>
                <h2 id="edit-trip-heading" className="mt-1 font-display text-2xl font-semibold">{t('Edit trip details')}</h2>
              </div>
              <button type="button" className="btn-ghost !px-2" onClick={() => setEditing(false)} aria-label={t('Cancel editing')}>
                <X size={18} />
              </button>
            </div>
            {actionError && <ErrorBox error={actionError} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">{t('Trip title')}</span>
                <input className="input" value={editForm.title} onChange={(event) => setEditForm((current) => ({ ...current, title: event.target.value }))} required maxLength={80} />
              </label>
              <label>
                <span className="label">{t('Start date')}</span>
                <input type="date" className="input" value={editForm.startDate} onChange={(event) => setEditForm((current) => ({ ...current, startDate: event.target.value }))} required />
              </label>
              <label>
                <span className="label">{t('End date')}</span>
                <input type="date" className="input" value={editForm.endDate} onChange={(event) => setEditForm((current) => ({ ...current, endDate: event.target.value }))} required min={editForm.startDate} />
              </label>
              <label>
                <span className="label">{t('Number of travellers')}</span>
                <input type="number" className="input" value={editForm.travelers} onChange={(event) => setEditForm((current) => ({ ...current, travelers: event.target.value }))} required min={1} max={20} />
              </label>
              <label>
                <span className="label">{t('Origin city')}</span>
                <input className="input" value={editForm.originCity} onChange={(event) => setEditForm((current) => ({ ...current, originCity: event.target.value }))} required maxLength={100} />
              </label>
              <label>
                <span className="label">{t('Budget preference')}</span>
                <select className="input" value={editForm.budgetLevel} onChange={(event) => setEditForm((current) => ({ ...current, budgetLevel: event.target.value }))}>
                  <option value="budget">{t('Budget')}</option>
                  <option value="mid">{t('Mid-range')}</option>
                  <option value="luxury">{t('Premium')}</option>
                </select>
              </label>
              <label>
                <span className="label">{t('Travel pace')}</span>
                <select className="input" value={editForm.pace} onChange={(event) => setEditForm((current) => ({ ...current, pace: event.target.value }))}>
                  <option value="relaxed">{t('relaxed')}</option>
                  <option value="balanced">{t('balanced')}</option>
                  <option value="packed">{t('packed')}</option>
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className="label">{t('Trip notes')}</span>
                <textarea className="input min-h-24" value={editForm.notes} onChange={(event) => setEditForm((current) => ({ ...current, notes: event.target.value }))} maxLength={2000} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setEditing(false)} disabled={savingTrip}>{t('Cancel')}</button>
              <button type="submit" className="btn-primary" disabled={savingTrip}>
                <Save size={15} /> {savingTrip ? t('Saving…') : t('Save trip changes')}
              </button>
            </div>
          </form>
        </section>
      )}

      <OfflinePackPanel data={data} />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 animate-rise" key={tab}>
        {tab === 'itinerary' && <ItineraryView trip={trip} itinerary={itinerary} currency={budget?.currency || user?.preferences?.currency || 'INR'} onChange={onItineraryChange} />}
        {tab === 'budget' && (
          <>
            <ErrorBox error={budgetError} className="mb-4" />
            <BudgetPanel trip={trip} budget={budget} insights={insights} onChange={onBudgetChange} />
          </>
        )}
        {tab === 'overview' && <TripOverview trip={trip} hasItinerary={Boolean(itinerary)} hasBudget={Boolean(budget)} onGoTo={setTab} />}
      </div>
    </div>
  )
}
