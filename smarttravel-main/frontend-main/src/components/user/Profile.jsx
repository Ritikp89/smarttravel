import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowUpRight,
  Award,
  Compass,
  Globe2,
  Heart,
  MapPin,
  PencilLine,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import {
  authApi,
  creatorItineraryApi,
  identityVerificationApi,
  soloTravelerApi,
  tripApi,
} from '../../services/api'
import { getCountryImage, getDestinationImage } from '../../services/travelImages'
import { Avatar } from '../Navbar'
import PreferencesForm from './PreferencesForm'
import IdentityVerificationPanel from './IdentityVerificationPanel'
import { BUDGET_LABEL, ErrorBox, formatDate, PACE_LABEL, PageHeader, Spinner } from '../ui'
import './profile.css'

const privacyOptions = [
  ['showFirstName', 'First name', 'Show your first name to potential travel buddies.'],
  ['showAgeBand', 'Age band', 'Show your verified age range to potential travel buddies.'],
  ['showDestination', 'Destination', 'Show destinations from trips you have opted into matching.'],
  ['showDates', 'Travel dates', 'Show dates from trips you have opted into matching.'],
  ['showInterests', 'Travel interests', 'Show your interests to potential travel buddies.'],
  ['showBudget', 'Budget style', 'Show your preferred budget style to potential travel buddies.'],
  ['showTravelStyle', 'Travel style', 'Show your preferred travel style to potential travel buddies.'],
]

export default function Profile() {
  const { user, setUser, updateProfile } = useAuth()
  const { t, locale } = useLanguage()
  const { hash } = useLocation()
  const [verification, setVerification] = useState(null)
  const [verificationError, setVerificationError] = useState('')
  const [editing, setEditing] = useState(false)
  const [trips, setTrips] = useState([])
  const [createdRoutes, setCreatedRoutes] = useState([])
  const [loadingDashboard, setLoadingDashboard] = useState(true)
  const [dashboardError, setDashboardError] = useState('')

  const loadVerification = useCallback(async () => {
    try {
      setVerification(await identityVerificationApi.status())
      setVerificationError('')
    } catch (err) {
      setVerificationError(err.message)
    }
  }, [])

  useEffect(() => {
    loadVerification()
  }, [loadVerification])

  useEffect(() => {
    if (hash === '#identity-verification') {
      document.getElementById('identity-verification')?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [hash])

  useEffect(() => {
    let active = true
    const loadDashboard = async () => {
      const results = await Promise.allSettled([
        authApi.me(),
        tripApi.list(),
        creatorItineraryApi.list({ creator: user._id }),
      ])
      if (!active) return

      const errors = []
      if (results[0].status === 'fulfilled') setUser(results[0].value)
      else errors.push(results[0].reason.message)

      if (results[1].status === 'fulfilled') setTrips(results[1].value)
      else errors.push(results[1].reason.message)

      if (results[2].status === 'fulfilled') setCreatedRoutes(results[2].value.itineraries || [])
      else errors.push(results[2].reason.message)

      setDashboardError(errors.join(' · '))
      setLoadingDashboard(false)
    }

    loadDashboard()
    return () => { active = false }
  }, [setUser, user._id])

  const completedTrips = useMemo(
    () => trips.filter((trip) => trip.status === 'completed'),
    [trips]
  )
  const visitedDestinations = useMemo(() => {
    const destinations = new Map()
    completedTrips.forEach((trip) => {
      const destination = trip.destination
      if (!destination || typeof destination !== 'object') return
      const key = destination._id || destination.slug || destination.name
      if (key && !destinations.has(String(key))) destinations.set(String(key), destination)
    })
    return [...destinations.values()]
  }, [completedTrips])
  const visitedCountries = useMemo(
    () => [...new Set(visitedDestinations.map((destination) => destination.country).filter(Boolean))],
    [visitedDestinations]
  )
  const savedDestinations = (user.savedDestinations || [])
    .filter((destination) => destination && typeof destination === 'object' && destination.name)
  const fallbackCover = getCountryImage(user.preferences?.homeCountry)

  const achievements = [
    {
      title: 'First journey',
      description: completedTrips.length ? 'A completed trip is in your travel journal.' : 'Complete a trip to earn this milestone.',
      earned: completedTrips.length > 0,
      icon: Compass,
    },
    {
      title: 'Country collector',
      description: visitedCountries.length >= 3 ? `You have explored ${visitedCountries.length} countries.` : 'Visit three countries to earn this milestone.',
      earned: visitedCountries.length >= 3,
      icon: Globe2,
    },
    {
      title: 'Route maker',
      description: createdRoutes.length ? `${createdRoutes.length} route${createdRoutes.length === 1 ? '' : 's'} created.` : 'Publish or draft a route to earn this milestone.',
      earned: createdRoutes.length > 0,
      icon: RouteIcon,
    },
  ]

  return (
    <div className="profile-page">
      <PageHeader eyebrow="Traveler profile" title="Your journeys, in one place">
        A thoughtful home for your travel story, preferences, and the places you have saved.
      </PageHeader>

      <section className="profile-hero" aria-label={t('Traveler profile')}>
        <img
          className="profile-hero__cover"
          src={user.coverImageUrl || fallbackCover}
          alt=""
          onError={(event) => {
            if (event.currentTarget.src !== fallbackCover) event.currentTarget.src = fallbackCover
          }}
        />
        <div className="profile-hero__shade" />
        <div className="profile-hero__topline">
          <span>{t('Your travel journal')}</span>
          <button type="button" className="profile-hero__edit" onClick={() => setEditing((current) => !current)}>
            <PencilLine size={15} /> {t(editing ? 'Close editor' : 'Edit profile')}
          </button>
        </div>
        <div className="profile-hero__copy">
          <p>{user.preferences?.homeCity || t('The world is open')}</p>
          <h2>{user.name}</h2>
          <div>{user.bio || t('Collecting places, stories, and small moments along the way.')}</div>
        </div>
      </section>

      <section className="profile-identity card" aria-label={t('Profile overview')}>
        <Avatar user={user} size="xl" />
        <div className="profile-identity__copy">
          <p className="eyebrow">{t('Traveler since {date}', { date: formatDate(user.createdAt, 'yyyy', locale) })}</p>
          <h2>{user.name}</h2>
          <p>
            <MapPin size={15} aria-hidden="true" />
            {user.preferences?.homeCity
              ? [user.preferences.homeCity, user.preferences.homeCountry].filter(Boolean).join(', ')
              : t('Add a home city in your travel preferences')}
          </p>
        </div>
        <Link to="/trips/new" className="btn-primary profile-identity__action">
          <Compass size={16} /> {t('Plan a trip')}
        </Link>
      </section>

      {editing && (
        <ProfileDetailsForm
          user={user}
          onSave={updateProfile}
          onClose={() => setEditing(false)}
        />
      )}

      <ErrorBox error={dashboardError} className="mt-5" />

      <section className="profile-stat-grid" aria-label={t('Travel statistics')}>
        <ProfileStat icon={Globe2} label={t('Countries visited')} value={visitedCountries.length} />
        <ProfileStat icon={Compass} label={t('Completed trips')} value={completedTrips.length} />
        <ProfileStat icon={RouteIcon} label={t('Routes created')} value={createdRoutes.length} />
        <ProfileStat icon={Heart} label={t('Saved destinations')} value={savedDestinations.length} />
      </section>

      <section className="profile-preferences-card card" aria-label={t('Travel preferences overview')}>
        <div>
          <span>{t('Preferred budget')}</span>
          <strong>{t(BUDGET_LABEL[user.preferences?.budgetLevel] || BUDGET_LABEL.mid)}</strong>
        </div>
        <div>
          <span>{t('Usual pace')}</span>
          <strong>{t(PACE_LABEL[user.preferences?.travelPace] || PACE_LABEL.balanced)}</strong>
        </div>
        <div className="profile-preferences-card__interests">
          <span>{t('Travel interests')}</span>
          <div>
            {(user.preferences?.interests || []).length
              ? user.preferences.interests.map((interest) => <span className="profile-country-chip" key={interest}>{t(interest)}</span>)
              : <small>{t('Add interests in your travel preferences')}</small>}
          </div>
        </div>
      </section>

      {loadingDashboard && <Spinner label="Loading your travel profile…" />}

      <section className="profile-section">
        <SectionHeading eyebrow={t('Your next inspiration')} title={t('Saved destinations')} count={savedDestinations.length} />
        {savedDestinations.length ? (
          <div className="profile-destination-grid">
            {savedDestinations.map((destination) => (
              <Link
                to={`/explore/${destination.slug}`}
                className="profile-destination-card"
                key={destination._id}
              >
                <img
                  src={getDestinationImage(destination)}
                  alt=""
                  loading="lazy"
                  onError={(event) => { event.currentTarget.src = getCountryImage(destination.country) }}
                />
                <span className="profile-destination-card__shade" />
                <span className="profile-destination-card__copy">
                  <small>{destination.country}</small>
                  <strong>{destination.name}</strong>
                </span>
                <ArrowUpRight size={18} className="profile-destination-card__arrow" />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyProfileState
            icon={Heart}
            text={t('Save destinations from Explore and your shortlist will live here.')}
            action={<Link to="/explore" className="btn-secondary">{t('Explore destinations')}</Link>}
          />
        )}
      </section>

      <section className="profile-section">
        <SectionHeading eyebrow={t('Made by you')} title={t('Created routes')} count={createdRoutes.length} />
        {createdRoutes.length ? (
          <div className="profile-route-list">
            {createdRoutes.slice(0, 4).map((route) => (
              <Link to={`/creator-routes/${route._id}`} className="profile-route-card" key={route._id}>
                <img
                  src={getDestinationImage(route.destination)}
                  alt=""
                  loading="lazy"
                  onError={(event) => { event.currentTarget.src = getCountryImage(route.destination?.country) }}
                />
                <div>
                  <span>{route.status === 'published' ? t('Published route') : t('Draft route')}</span>
                  <h3>{route.title}</h3>
                  <p>{[route.destination?.name, route.destination?.country].filter(Boolean).join(' · ')}</p>
                </div>
                <ArrowUpRight size={18} />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyProfileState
            icon={RouteIcon}
            text={t('Your itineraries and shared routes will appear here.')}
            action={<Link to="/creator-routes/new" className="btn-secondary">{t('Create a route')}</Link>}
          />
        )}
      </section>

      <div className="profile-lower-grid">
        <section className="profile-section profile-section--panel">
          <SectionHeading eyebrow={t('Your travel map')} title={t('Places visited')} count={visitedDestinations.length} />
          {visitedDestinations.length ? (
            <>
              <div className="profile-country-list">
                {visitedCountries.map((country) => <span className="profile-country-chip" key={country}><Globe2 size={14} />{country}</span>)}
              </div>
              <div className="profile-visited-list">
                {visitedDestinations.map((destination) => (
                  <Link to={`/explore/${destination.slug}`} key={destination._id || destination.slug}>
                    <MapPin size={15} />
                    <span>{destination.name}</span>
                    <small>{destination.country}</small>
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <EmptyProfileState
              icon={MapPin}
              text={t('Places from trips you mark completed will be collected here.')}
            />
          )}
        </section>

        <section className="profile-section profile-section--panel">
          <SectionHeading eyebrow={t('Little milestones')} title={t('Travel achievements')} />
          <div className="profile-achievements">
            {achievements.map(({ title, description, earned, icon: Icon }) => (
              <div className={`profile-achievement${earned ? ' is-earned' : ''}`} key={title}>
                <span><Icon size={18} /></span>
                <div>
                  <strong>{t(title)}</strong>
                  <p>{t(description)}</p>
                </div>
                {earned && <Award size={17} className="profile-achievement__badge" aria-label={t('Earned')} />}
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="profile-settings">
        <div className="profile-settings__heading">
          <div>
            <p className="eyebrow">{t('Make it yours')}</p>
            <h2>{t('Preferences & settings')}</h2>
          </div>
          <Sparkles size={20} aria-hidden="true" />
        </div>
        <PreferencesForm user={user} onSave={updateProfile} />
        <PrivacySettings />
        <AccountForm user={user} onSave={updateProfile} />
        <div id="identity-verification">
          <IdentityVerificationPanel
            verification={verification}
            onRefresh={loadVerification}
            statusError={verificationError}
          />
        </div>
      </section>
    </div>
  )
}

function ProfileStat({ icon: Icon, label, value }) {
  return (
    <div className="profile-stat card">
      <span><Icon size={17} /></span>
      <strong>{value}</strong>
      <small>{label}</small>
    </div>
  )
}

function SectionHeading({ eyebrow, title, count }) {
  return (
    <div className="profile-section__heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {count !== undefined && <span className="profile-section__count">{count}</span>}
    </div>
  )
}

function EmptyProfileState({ icon: Icon, text, action }) {
  return (
    <div className="profile-empty">
      <span><Icon size={19} /></span>
      <p>{text}</p>
      {action}
    </div>
  )
}

function ProfileDetailsForm({ user, onSave, onClose }) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState({
    name: user.name || '',
    bio: user.bio || '',
    avatarUrl: user.avatarUrl || '',
    coverImageUrl: user.coverImageUrl || '',
  })
  const [state, setState] = useState({})

  const submit = async (event) => {
    event.preventDefault()
    setState({ busy: true })
    try {
      await onSave({
        name: draft.name.trim(),
        bio: draft.bio.trim(),
        avatarUrl: draft.avatarUrl.trim(),
        coverImageUrl: draft.coverImageUrl.trim(),
      })
      onClose()
    } catch (error) {
      setState({ error: error.message })
    }
  }

  return (
    <form className="profile-editor card" onSubmit={submit}>
      <div className="profile-editor__heading">
        <div>
          <p className="eyebrow">{t('Profile details')}</p>
          <h2>{t('Edit your traveler profile')}</h2>
        </div>
        <button type="button" className="btn-ghost" onClick={onClose}>{t('Cancel')}</button>
      </div>
      <ErrorBox error={state.error} />
      <div className="profile-editor__fields">
        <div>
          <label className="label" htmlFor="profile-name">{t('Name')}</label>
          <input
            id="profile-name"
            className="input"
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            maxLength={60}
            required
          />
        </div>
        <div className="profile-editor__wide">
          <label className="label" htmlFor="profile-bio">{t('Short biography')}</label>
          <textarea
            id="profile-bio"
            className="input min-h-24 resize-y"
            value={draft.bio}
            onChange={(event) => setDraft((current) => ({ ...current, bio: event.target.value }))}
            maxLength={240}
            placeholder={t('A few words about how you like to travel')}
          />
          <small className="profile-field-hint">{draft.bio.length}/240</small>
        </div>
        <div>
          <label className="label" htmlFor="profile-avatar">{t('Profile picture URL')}</label>
          <input
            id="profile-avatar"
            type="url"
            className="input"
            value={draft.avatarUrl}
            onChange={(event) => setDraft((current) => ({ ...current, avatarUrl: event.target.value }))}
            placeholder="https://…"
          />
          <small className="profile-field-hint">{t('Use a secure HTTPS image link. Leave blank to use your initials.')}</small>
        </div>
        <div>
          <label className="label" htmlFor="profile-cover">{t('Cover image URL')}</label>
          <input
            id="profile-cover"
            type="url"
            className="input"
            value={draft.coverImageUrl}
            onChange={(event) => setDraft((current) => ({ ...current, coverImageUrl: event.target.value }))}
            placeholder="https://…"
          />
          <small className="profile-field-hint">{t('Use a secure HTTPS image link. Leave blank for a destination-inspired cover.')}</small>
        </div>
      </div>
      <div className="profile-editor__actions">
        <button type="submit" className="btn-primary" disabled={state.busy}>
          {state.busy ? t('Saving…') : t('Save profile')}
        </button>
      </div>
    </form>
  )
}

function PrivacySettings() {
  const { t } = useLanguage()
  const [privacy, setPrivacy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    soloTravelerApi.privacy()
      .then((value) => { if (active) setPrivacy(value) })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const toggle = async (field) => {
    const previous = privacy
    const next = { ...privacy, [field]: !privacy[field] }
    setPrivacy(next)
    setBusy(true)
    setError('')
    try {
      setPrivacy(await soloTravelerApi.updatePrivacy(next))
    } catch (err) {
      setPrivacy(previous)
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="profile-settings-card card">
      <div className="profile-settings-card__heading">
        <span><ShieldCheck size={18} /></span>
        <div>
          <h3>{t('Privacy settings')}</h3>
          <p>{t('Control what appears to people in Travel Buddies. Your full profile and account details remain private.')}</p>
        </div>
      </div>
      <ErrorBox error={error} />
      {loading ? (
        <p className="profile-settings-card__loading">{t('Loading privacy settings…')}</p>
      ) : privacy ? (
        <div className="profile-privacy-list">
          {privacyOptions.map(([field, label, description]) => (
            <label className="profile-privacy-row" key={field}>
              <span>
                <strong>{t(label)}</strong>
                <small>{t(description)}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={Boolean(privacy[field])}
                onChange={() => toggle(field)}
                disabled={busy}
                aria-label={t(label)}
              />
            </label>
          ))}
        </div>
      ) : (
        <p className="profile-settings-card__loading">{t('Privacy settings are unavailable right now.')}</p>
      )}
    </section>
  )
}

function AccountForm({ user, onSave }) {
  const { t } = useLanguage()
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState({})

  const submit = async (event) => {
    event.preventDefault()
    if (!password) {
      setState({ error: 'Enter a new password to save account settings' })
      return
    }
    setState({ busy: true })
    try {
      await onSave({ password, currentPassword })
      setPassword('')
      setCurrentPassword('')
      setState({ ok: true })
    } catch (error) {
      setState({ error: error.message })
    }
  }

  return (
    <form onSubmit={submit} className="profile-settings-card card">
      <div className="profile-settings-card__heading">
        <span><ShieldCheck size={18} /></span>
        <div>
          <h3>{t('Account settings')}</h3>
          <p>{t('Your sign-in email and password are managed securely on your account.')}</p>
        </div>
      </div>
      <ErrorBox error={state.error} />
      <div className="profile-account-fields">
        <div>
          <label className="label" htmlFor="profile-email">{t('Email address')}</label>
          <input id="profile-email" className="input" value={user.email} readOnly />
        </div>
        <div>
          <label className="label" htmlFor="profile-current-password">{t('Current password')}</label>
          <input
            id="profile-current-password"
            type="password"
            autoComplete="current-password"
            className="input"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            placeholder={t('Required to change password')}
          />
        </div>
        <div>
          <label className="label" htmlFor="profile-new-password">{t('New password')}</label>
          <input
            id="profile-new-password"
            type="password"
            autoComplete="new-password"
            minLength={6}
            className="input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t('At least 6 characters')}
          />
        </div>
      </div>
      <div className="profile-editor__actions">
        {state.ok && <span className="text-sm text-moss-600">{t('Saved.')}</span>}
        <button type="submit" disabled={state.busy} className="btn-secondary">
          {state.busy ? t('Saving…') : t('Update password')}
        </button>
      </div>
    </form>
  )
}
