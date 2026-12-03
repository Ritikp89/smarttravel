import { Link } from 'react-router-dom'
import { differenceInCalendarDays } from 'date-fns'
import { CalendarDays, Users } from 'lucide-react'
import clsx from 'clsx'
import { useLanguage } from '../../context/LanguageContext'
import { formatDate, money } from '../ui'
import { getDestinationFallback, getDestinationImage } from '../../services/travelImages'

const STATUS = {
  planning: 'bg-sky-100 text-sky-500',
  booked: 'bg-moss-100 text-moss-700',
  completed: 'bg-cream text-soot',
  cancelled: 'bg-clay-50 text-clay-600',
}

export function tripCountdown(trip, t = (text) => text) {
  const start = new Date(trip.startDate)
  const end = new Date(trip.endDate)
  const now = new Date()
  const toStart = differenceInCalendarDays(start, now)
  if (toStart > 1) return t('in {count} days', { count: toStart })
  if (toStart === 1) return t('tomorrow')
  if (toStart === 0) return t('today!')
  if (differenceInCalendarDays(end, now) >= 0) return t('happening now')
  return t('done')
}

export default function TripCard({ trip, compact = false }) {
  const { t, locale } = useLanguage()
  const d = trip.destination
  const range = `${formatDate(trip.startDate, 'd MMM', locale)} – ${formatDate(trip.endDate, 'd MMM yyyy', locale)}`
  const duration = trip.days || differenceInCalendarDays(new Date(trip.endDate), new Date(trip.startDate)) + 1
  const countryImage = getDestinationImage(d, trip.coverImage)
  const isDraft = trip.status === 'planning' && !trip.hasItinerary && new Date(trip.startDate) >= new Date().setHours(0, 0, 0, 0)
  const isPast = new Date(trip.endDate) < new Date().setHours(0, 0, 0, 0)
  const displayStatus = trip.status === 'cancelled'
    ? 'cancelled'
    : trip.status === 'completed' || isPast
      ? 'completed'
      : isDraft
        ? 'draft'
        : trip.status
  const statusLabel = displayStatus === 'draft' ? t('Draft') : t(displayStatus)
  const progress = { draft: 33, planning: 33, booked: 67, completed: 100 }[displayStatus]

  return (
    <Link to={`/trips/${trip._id}`} className={clsx('card group flex overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lift', compact ? 'flex-row' : 'flex-col')}>
      <div className={clsx('relative shrink-0 overflow-hidden bg-sand', compact ? 'w-28 sm:w-40' : 'aspect-[16/9]')}>
        <img
          src={countryImage}
          alt={t('{name} trip', { name: d?.country || d?.name || t('Country') })}
          onError={(event) => {
            event.currentTarget.onerror = null
            event.currentTarget.src = getDestinationFallback(d)
          }}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
        {!compact && (
          <span className={clsx('absolute left-3 top-3 rounded-full px-2 py-0.5 text-xs font-semibold capitalize', STATUS[displayStatus === 'draft' ? 'planning' : displayStatus])}>
            {statusLabel}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wider text-stone">{d?.name}, {d?.country}</p>
            <h3 className="font-display text-xl font-semibold leading-tight">{trip.title}</h3>
          </div>
          <span className="shrink-0 rounded-full bg-cream px-2 py-0.5 text-xs text-soot">{tripCountdown(trip, t)}</span>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soot">
          <span className="flex items-center gap-1"><CalendarDays size={12} /> {range}</span>
          <span>{duration} {t('days')}</span>
          <span className="flex items-center gap-1"><Users size={12} /> {trip.travelers}</span>
        </div>

        {!compact && displayStatus !== 'cancelled' && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-stone">{t('Trip progress')}</span>
              <span className="font-medium text-soot">{t(displayStatus === 'draft' ? 'Draft' : displayStatus)}</span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-sand/70"
              role="progressbar"
              aria-label={t('Trip progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <div className="h-full rounded-full bg-clay-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-stone">
              <span>{t('Plan')}</span><span>{t('Booked')}</span><span>{t('Completed')}</span>
            </div>
          </div>
        )}

        <div className="mt-auto flex items-center justify-between pt-4 text-xs">
          <span className={trip.hasItinerary ? 'text-moss-600' : 'text-stone'}>
            {trip.hasItinerary ? t('{count} activities planned', { count: trip.activityCount }) : t('No itinerary yet')}
          </span>
          {trip.budgetTotal != null
            ? <span className="font-semibold text-ink">{money(trip.budgetTotal, trip.currency, locale)}</span>
            : <span className="text-stone">{t('Budget not estimated')}</span>}
        </div>
      </div>
    </Link>
  )
}
