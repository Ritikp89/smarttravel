import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, Heart, MapPin, Share2, Star, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { money } from '../ui'
import { getDestinationFallback, getDestinationImage } from '../../services/travelImages'
import { convertCurrency, normalizeCurrency } from '../../services/currency'
import './explore.css'

export default function DestinationCard({ destination: d, budgetLevel, onDelete }) {
  const { isAuthed, isSaved, toggleSaved, user } = useAuth()
  const { t, locale } = useLanguage()
  const reduceMotion = useReducedMotion()
  const level = budgetLevel || user?.preferences?.budgetLevel || 'mid'
  const saved = isSaved(d._id)
  const match = d.recommendation?.score
  const coverImage = getDestinationImage(d)
  const currency = normalizeCurrency(user?.preferences?.currency)
  const ownerId = d.createdBy?._id || d.createdBy
  const canDelete = isAuthed && ownerId && String(ownerId) === String(user?._id)
  const bestMonths = (d.bestMonths || [])
    .slice(0, 3)
    .map((month) => new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2024, month - 1, 1)))
    .join(' · ')

  const onSave = async (event) => {
    event.preventDefault()
    event.stopPropagation()
    try {
      await toggleSaved(d._id)
    } catch {
      // The API error is already surfaced by the auth context.
    }
  }

  const onShare = async (event) => {
    event.preventDefault()
    event.stopPropagation()
    const url = `${window.location.origin}/explore/${d.slug}`
    const shareData = {
      title: `${d.name}, ${d.country}`,
      text: d.tagline || `Explore ${d.name}, ${d.country}`,
      url,
    }

    try {
      if (navigator.share) {
        await navigator.share(shareData)
      } else {
        await navigator.clipboard.writeText(url)
        window.alert(t('Destination link copied'))
      }
    } catch (error) {
      if (error?.name !== 'AbortError') window.alert(t('Could not share this destination'))
    }
  }

  return (
    <motion.article
      className="destination-card-shell"
      whileHover={reduceMotion ? undefined : { y: -5, rotateX: 1.2 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24 }}
      style={{ transformPerspective: 1000, transformStyle: 'preserve-3d' }}
    >
      <Link to={`/explore/${d.slug}`} className="destination-card">
        <div className="destination-card__image">
          <img
            src={coverImage}
            alt={`${d.name}, ${d.country}`}
            loading="lazy"
            decoding="async"
            onError={(event) => {
              event.currentTarget.onerror = null
              event.currentTarget.src = getDestinationFallback(d)
            }}
          />
          <span className="destination-card__image-shade" />
          <div className="destination-card__image-copy">
            <p>
              <MapPin size={12} /> {d.country} <span>·</span> {d.region}
              {d.rating != null && (
                <span className="destination-card__rating"><Star size={11} className="fill-current" /> {Number(d.rating).toFixed(1)}</span>
              )}
            </p>
            <h3>{d.name}</h3>
          </div>
          {match != null && <span className="destination-card__match">{match}% {t('match')}</span>}
        </div>

        <div className="destination-card__body">
          <p className="destination-card__tagline">{d.tagline}</p>
          <div className="destination-card__facts">
            <span>
              <span className="destination-card__fact-label">{t('From')}</span>
              <strong>~{money(convertCurrency(d.dailyCost?.[level], currency), currency, locale)}</strong>
              <small>{t('/day per person')}</small>
            </span>
            {bestMonths && (
              <span className="destination-card__season">
                <CalendarDays size={13} />
                <span><span className="destination-card__fact-label">{t('Best time')}</span><strong>{bestMonths}</strong></span>
              </span>
            )}
          </div>
          {d.tags?.length > 0 && (
            <div className="destination-card__tags">
              {d.tags.slice(0, 3).map((tag) => <span key={tag}>{t(tag)}</span>)}
            </div>
          )}
          {d.recommendation?.reasons?.[0] && (
            <p className="destination-card__reason">{t(d.recommendation.reasons[0])}</p>
          )}
          <span className="destination-card__discover">
            {t('Explore destination')} <ArrowUpRight size={16} />
          </span>
        </div>
      </Link>

      {isAuthed && (
        <div className="destination-card__actions">
          <button type="button" onClick={onShare} aria-label={t('Share {name}', { name: d.name })} title={t('Share destination')}>
            <Share2 size={15} />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (window.confirm(t('Delete {name} and its trips?', { name: d.name }))) onDelete?.(d)
              }}
              aria-label={t('Delete {name}', { name: d.name })}
              title={t('Delete destination')}
              className="destination-card__delete"
            >
              <Trash2 size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            aria-label={t(saved ? 'Remove from saved' : 'Save destination')}
            aria-pressed={saved}
            className={clsx('destination-card__save', saved && 'is-saved')}
          >
            <Heart size={15} className={saved ? 'fill-current' : ''} />
          </button>
        </div>
      )}
    </motion.article>
  )
}
