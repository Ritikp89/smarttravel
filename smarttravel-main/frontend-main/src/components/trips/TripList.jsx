import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, Clock3, Plus, X } from 'lucide-react'
import { tripApi } from '../../services/api'
import { useLanguage } from '../../context/LanguageContext'
import TripCard from './TripCard'
import { Empty, ErrorBox, PageHeader, Spinner } from '../ui'

export default function TripList() {
  const { t } = useLanguage()
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('upcoming')

  const load = () => {
    tripApi.list().then(setTrips).catch(setError)
  }
  const retry = () => {
    setError(null)
    load()
  }
  useEffect(load, [])

  const grouped = useMemo(() => {
    if (!trips) return { upcoming: [], completed: [], drafts: [], cancelled: [] }
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const dateKey = (value) => String(value).slice(0, 10)
    const groups = { upcoming: [], completed: [], drafts: [], cancelled: [] }
    trips.forEach((trip) => {
      if (trip.status === 'cancelled') {
        groups.cancelled.push(trip)
      } else if (trip.status === 'completed' || dateKey(trip.endDate) < today) {
        groups.completed.push(trip)
      } else if (trip.status === 'planning' && !trip.hasItinerary && dateKey(trip.startDate) >= today) {
        groups.drafts.push(trip)
      } else {
        groups.upcoming.push(trip)
      }
    })
    groups.completed.reverse()
    groups.cancelled.reverse()
    return groups
  }, [trips])

  const shown = grouped[tab]
  const tabs = [
    { key: 'upcoming', Icon: CalendarDays, label: t('Upcoming ({count})', { count: grouped.upcoming.length }) },
    { key: 'completed', Icon: Check, label: t('Completed ({count})', { count: grouped.completed.length }) },
    { key: 'drafts', Icon: Clock3, label: t('Drafts ({count})', { count: grouped.drafts.length }) },
    { key: 'cancelled', Icon: X, label: t('Cancelled ({count})', { count: grouped.cancelled.length }) },
  ]

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader
        eyebrow="My trips"
        title="Everywhere you're going"
        aside={
          <Link to="/trips/new" className="btn-primary"><Plus size={16} /> {t('Plan a trip')}</Link>
        }
      />

      <section className="relative mb-7 overflow-hidden rounded-[1.75rem] border border-sand/70 bg-[#f2e8dc] px-5 py-7 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border border-clay-700/15" />
        <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">{t('Your travel ledger')}</p>
            <h2 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">{t('Every trip, thoughtfully in one place.')}</h2>
            <p className="mt-2 text-sm leading-6 text-soot">{t('Track what is coming up, revisit the journeys you have taken, and pick up planning where you left off.')}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:min-w-64">
            <div className="rounded-2xl bg-white/70 p-4">
              <p className="font-display text-2xl font-semibold">{grouped.upcoming.length}</p>
              <p className="mt-1 text-xs text-stone">{t('Upcoming trips')}</p>
            </div>
            <div className="rounded-2xl bg-white/70 p-4">
              <p className="font-display text-2xl font-semibold">{grouped.completed.length}</p>
              <p className="mt-1 text-xs text-stone">{t('Journeys completed')}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mb-6 flex flex-wrap gap-1 border-b border-sand/70" role="group" aria-label={t('Trip collections')}>
        {tabs.map(({ key, Icon, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition ${tab === key ? 'border-ink font-medium text-ink' : 'border-transparent text-stone hover:text-ink'}`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'drafts' && (
        <p className="mb-4 text-xs text-stone">{t('Drafts are planning trips without a saved itinerary.')}</p>
      )}
      {error ? (
        <ErrorBox error={error} onRetry={retry} />
      ) : !trips ? (
        <Spinner label="Loading your trips…" />
      ) : shown.length === 0 ? (
        <Empty
          title={{
            upcoming: 'Nothing on the calendar',
            completed: 'No completed trips yet',
            drafts: 'No drafts yet',
            cancelled: 'No cancelled trips',
          }[tab]}
          illustration={{ upcoming: '🧳', completed: '📷', drafts: '📝', cancelled: '🌿' }[tab]}
          action={(tab === 'upcoming' || tab === 'drafts') && <Link to="/trips/new" className="btn-primary">{t('Plan your first trip')}</Link>}
        >
          {{
            upcoming: 'Pick a destination and some dates and we\'ll do the rest.',
            completed: 'Once a trip is finished, it will be collected here.',
            drafts: 'Trips still being planned will appear here.',
            cancelled: 'Cancelled trips will be collected here.',
          }[tab]}
        </Empty>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((t) => (
            <TripCard key={t._id} trip={t} />
          ))}
        </div>
      )}
    </div>
  )
}
