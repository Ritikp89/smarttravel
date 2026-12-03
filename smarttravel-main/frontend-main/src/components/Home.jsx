import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarRange, Check, Clock3, Coins, Compass, MapPin, Sparkles } from 'lucide-react'
import { animate, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { destinationApi } from '../services/api'
import { useAuth } from '../context/authContext'
import { useLanguage } from '../context/LanguageContext'
import { getDestinationImage } from '../services/travelImages'
import DestinationCard from './explore/DestinationCard'
import './home/home.css'

const HomeGlobe = lazy(() => import('./home/HomeGlobe'))

function AnimatedStat({ value, reduceMotion }) {
  const ref = useRef(null)
  const isInView = useInView(ref, { once: true, amount: 0.7 })
  const count = useMotionValue(0)
  const formattedCount = useTransform(count, (current) => Math.round(current).toLocaleString())

  useEffect(() => {
    if (!isInView || value == null) return
    const controls = animate(count, value, {
      duration: reduceMotion ? 0 : 1.15,
      ease: 'easeOut',
    })
    return () => controls.stop()
  }, [count, isInView, reduceMotion, value])

  return (
    <motion.span ref={ref} className="home-stat__value">
      {value == null || !isInView ? '—' : formattedCount}
    </motion.span>
  )
}

const steps = [
  {
    icon: Sparkles,
    title: 'Start with what matters to you',
    body: 'Choose your pace, travel style and interests. Your trip starts with you, not a trend list.',
  },
  {
    icon: CalendarRange,
    title: 'Shape a thoughtful itinerary',
    body: 'Get a day-by-day draft with time between stops, room to pause, and every activity still editable.',
  },
  {
    icon: Coins,
    title: 'Travel with a clearer budget',
    body: 'See accommodation, meals, activities and shared transport as separate, explainable estimates.',
  },
]

export default function Home() {
  const { isAuthed } = useAuth()
  const { t } = useLanguage()
  const [picks, setPicks] = useState([])
  const [popularDestinations, setPopularDestinations] = useState([])
  const [popularStatus, setPopularStatus] = useState('loading')
  const [catalogStats, setCatalogStats] = useState(null)
  const [statsStatus, setStatsStatus] = useState('loading')
  const [experiences, setExperiences] = useState([])
  const [experiencesStatus, setExperiencesStatus] = useState('loading')
  const reduceMotion = useReducedMotion()
  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const springX = useSpring(pointerX, { stiffness: 90, damping: 20, mass: 0.6 })
  const springY = useSpring(pointerY, { stiffness: 90, damping: 20, mass: 0.6 })
  const copyStyle = {
    x: useTransform(springX, [-1, 1], [3, -3]),
    y: useTransform(springY, [-1, 1], [2, -2]),
    rotateX: useTransform(springY, [-1, 1], [1.5, -1.5]),
    rotateY: useTransform(springX, [-1, 1], [-2, 2]),
  }
  const visualStyle = {
    rotateX: useTransform(springY, [-1, 1], [5, -5]),
    rotateY: useTransform(springX, [-1, 1], [-7, 7]),
    z: useTransform(springY, [-1, 1], [0, 12]),
  }

  const handlePointerMove = (event) => {
    if (reduceMotion || event.pointerType !== 'mouse') return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return

    pointerX.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1)
    pointerY.set(((event.clientY - bounds.top) / bounds.height) * 2 - 1)
  }

  const resetPointer = () => {
    pointerX.set(0)
    pointerY.set(0)
  }

  const globeDestinations = useMemo(() => {
    const seen = new Set()
    return [...picks, ...popularDestinations]
      .filter((destination) => {
        const { lat, lng } = destination.coordinates || {}
        if (
          !destination._id
          || lat == null
          || lng == null
          || !Number.isFinite(Number(lat))
          || !Number.isFinite(Number(lng))
          || seen.has(destination._id)
        ) return false
        seen.add(destination._id)
        return true
      })
      .slice(0, 6)
  }, [picks, popularDestinations])

  useEffect(() => {
    let cancelled = false

    destinationApi
      .recommended({ limit: 3 })
      .then(async ({ destinations = [] }) => {
        if (cancelled) return
        setPicks(destinations)
        if (!destinations.length) {
          setExperiencesStatus('empty')
          return
        }

        const results = await Promise.all(destinations.slice(0, 3).map(async (destination) => {
          try {
            const { activities = [] } = await destinationApi.activities(destination._id)
            return { destination, activity: activities[0] || null }
          } catch {
            return { destination, error: true }
          }
        }))
        if (cancelled) return

        const featured = results.filter((result) => result.activity)
        setExperiences(featured)
        setExperiencesStatus(featured.length ? 'ready' : results.some((result) => result.error) ? 'error' : 'empty')
      })
      .catch(() => {
        if (!cancelled) setExperiencesStatus('error')
      })

    destinationApi
      .list({ sort: 'popular', limit: 1000 })
      .then(({ destinations = [] }) => {
        if (cancelled) return
        setPopularDestinations(destinations.slice(0, 3))
        setPopularStatus(destinations.length ? 'ready' : 'empty')
        setCatalogStats({
          destinations: destinations.length,
          countries: new Set(destinations.map((destination) => destination.country).filter(Boolean)).size,
          interests: new Set(destinations.flatMap((destination) => destination.tags || [])).size,
        })
        setStatsStatus('ready')
      })
      .catch(() => {
        if (cancelled) return
        setPopularStatus('error')
        setStatsStatus('error')
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="home-page">
      <section className="home-hero" onPointerMove={handlePointerMove} onPointerLeave={resetPointer}>
        <div className="home-hero__grain" aria-hidden="true" />
        <div className="home-hero__inner">
          <motion.div
            className="home-hero__copy"
            style={copyStyle}
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, ease: [0.2, 0.7, 0.2, 1] }}
          >
            <p className="home-kicker"><span /> {t('Travel, considered')}</p>
            <h1>
              {t('Plan a trip that')} <em>{t('actually')}</em>
              <br className="hidden sm:block" /> {t('fits you.')}
            </h1>
            <p className="home-hero__subtitle">
              {t('Discover destinations, build personalized itineraries, and travel smarter with AI-powered planning.')}
            </p>
            <div className="home-hero__actions">
              <Link to={isAuthed ? '/trips/new' : '/register'} className="btn-primary home-cta">
                {t('Start Planning')} <ArrowRight size={17} />
              </Link>
              <Link to="/explore" className="home-secondary-cta">
                {t('Explore Destinations')} <ArrowRight size={16} />
              </Link>
            </div>
            <div className="home-proof">
              <span><Check size={14} /> {t('Plans shaped around your pace')}</span>
              <span><Check size={14} /> {t('Transparent cost estimates')}</span>
            </div>
          </motion.div>

          <motion.div className="home-hero__visual" style={visualStyle}>
            <Suspense fallback={<div className="globe-loading" aria-label={t('Loading the interactive globe')} />}>
              <HomeGlobe destinations={globeDestinations} />
            </Suspense>
            <div className="hero-note hero-note--top">
              <Compass size={15} />
              <span>{t('Your next story starts somewhere')}</span>
            </div>
            <div className="hero-note hero-note--bottom">
              <span className="hero-note__sparkle"><Sparkles size={14} /></span>
              <span>{t('Thoughtful plans, made personal')}</span>
            </div>
          </motion.div>
        </div>
        <div className="home-hero__bottom">
          <span>{t('Explore at your own pace')}</span>
          <span className="home-hero__rule" />
          <span>{t('Scroll to find your somewhere')}</span>
        </div>
      </section>

      <section className="home-values" aria-label={t('Smart Travel planning benefits')}>
        <div className="home-values__inner">
          <div><span>01</span><p>{t('Personalized to your travel style')}</p></div>
          <div><span>02</span><p>{t('Every day, thoughtfully paced')}</p></div>
          <div><span>03</span><p>{t('Budgets you can understand')}</p></div>
        </div>
      </section>

      <section className="home-steps">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="home-section-heading">
            <p className="eyebrow">{t('Why Smart Travel')}</p>
            <h2>{t('From first idea to a trip that feels like yours.')}</h2>
          </div>
          <div className="home-steps__grid">
            {steps.map(({ icon: Icon, title, body }, index) => (
              <motion.article
                key={title}
                className="home-step"
                initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: 0.5, delay: index * 0.08 }}
              >
                <span className="home-step__number">0{index + 1}</span>
                <div className="home-step__icon"><Icon size={20} /></div>
                <h3>{t(title)}</h3>
                <p>{t(body)}</p>
                <span className="home-step__line" />
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <section className="home-stats" aria-label={t('Smart Travel destination statistics')}>
        <div className="home-stats__inner">
          <motion.div
            className="home-stats__intro"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.5 }}
          >
            <p className="eyebrow">{t('A world of possibility')}</p>
            <h2>{t('Start with somewhere real.')}</h2>
          </motion.div>
          <div className="home-stats__grid">
            {[
              { label: t('Destinations in the catalog'), value: catalogStats?.destinations ?? null },
              { label: t('Countries to explore'), value: catalogStats?.countries ?? null },
              { label: t('Travel interests'), value: catalogStats?.interests ?? null },
            ].map((stat, index) => (
              <motion.div
                key={stat.label}
                className="home-stat"
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.45 }}
                transition={{ duration: 0.45, delay: index * 0.08 }}
              >
                <AnimatedStat value={stat.value} reduceMotion={reduceMotion} />
                <span className="home-stat__label">{stat.label}</span>
              </motion.div>
            ))}
          </div>
          {statsStatus === 'error' && (
            <p className="home-stats__notice" role="status">{t('Live destination statistics are temporarily unavailable.')}</p>
          )}
        </div>
      </section>

      <section className="home-destinations">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="home-section-heading home-section-heading--row">
            <div>
              <p className="eyebrow">{t('A few places to begin')}</p>
              <h2>{t(popularStatus === 'ready' ? 'Popular destinations' : 'Somewhere worth getting lost.')}</h2>
              <p>{t('Explore thoughtful picks from the Smart Travel destination catalog.')}</p>
            </div>
            <Link to="/explore" className="home-text-link">
              {t('View all destinations')} <ArrowRight size={15} />
            </Link>
          </div>
          {popularDestinations.length || picks.length ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {(popularDestinations.length ? popularDestinations : picks).map((destination) => (
                <DestinationCard key={destination._id} destination={destination} />
              ))}
            </div>
          ) : popularStatus === 'loading' ? (
            <div className="home-destinations__skeleton-grid" role="status" aria-label={t('Loading popular destinations')}>
              {[0, 1, 2].map((item) => <div key={item} className="home-destinations__skeleton" aria-hidden="true" />)}
            </div>
          ) : (
            <div className="home-experiences__empty" role="status">
              <p>{t(popularStatus === 'error' ? 'Popular destinations are temporarily unavailable.' : 'No destinations are available yet.')}</p>
              <Link to="/explore" className="home-text-link">{t('Explore destinations')} <ArrowRight size={15} /></Link>
            </div>
          )}
        </div>
      </section>

      <section className="home-experiences">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <motion.div
            className="home-section-heading home-section-heading--row"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.5 }}
          >
            <div>
              <p className="eyebrow">{t('Made for the way you travel')}</p>
              <h2>{t('Featured travel experiences')}</h2>
              <p>{t('Real activities from the destination catalog, ready to explore.')}</p>
            </div>
            <Link to="/explore" className="home-text-link">
              {t('Find your experience')} <ArrowRight size={15} />
            </Link>
          </motion.div>
          {experiences.length > 0 ? (
            <div className="home-experiences__grid">
              {experiences.map(({ destination, activity }, index) => (
                <motion.article
                  key={activity._id || `${destination._id}-${activity.name}`}
                  className="home-experience"
                  initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.5, delay: index * 0.1 }}
                >
                  <Link to={`/explore/${destination.slug || destination._id}`} className="home-experience__link">
                    <div className="home-experience__image">
                      <img src={getDestinationImage(destination)} alt={`${destination.name}, ${destination.country}`} loading="lazy" />
                      <span className="home-experience__category">{t(activity.category)}</span>
                    </div>
                    <div className="home-experience__body">
                      <p className="home-experience__place"><MapPin size={13} /> {destination.name}, {destination.country}</p>
                      <h3>{activity.name}</h3>
                      <p className="home-experience__description">{activity.description || destination.description}</p>
                      <div className="home-experience__footer">
                        {activity.durationHours ? (
                          <span><Clock3 size={14} /> {activity.durationHours} {t('hours')}</span>
                        ) : <span>{t('Explore this destination')}</span>}
                        <ArrowRight size={16} aria-hidden="true" />
                      </div>
                    </div>
                  </Link>
                </motion.article>
              ))}
            </div>
          ) : (
            <div className="home-experiences__empty" role="status">
              <p>{t(experiencesStatus === 'error' ? 'Featured experiences are temporarily unavailable.' : 'Featured activities will appear here as the destination catalog grows.')}</p>
              <Link to="/explore" className="home-text-link">{t('Explore destinations')} <ArrowRight size={15} /></Link>
            </div>
          )}
        </div>
      </section>

      <section className="home-stories">
        <div className="home-stories__inner">
          <motion.div
            className="home-stories__mark"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.55 }}
            aria-hidden="true"
          >
            <Sparkles size={25} />
          </motion.div>
          <motion.div
            className="home-stories__copy"
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.55, delay: 0.08 }}
          >
            <p className="eyebrow">{t('Traveler stories')}</p>
            <h2>{t('Thoughtful travel starts with listening.')}</h2>
            <p>{t('We feature real traveler voices only with permission. Share what would make planning your next trip feel more personal.')}</p>
            <button
              type="button"
              className="home-stories__action"
              onClick={() => window.dispatchEvent(new Event('smart-travel:open-feedback'))}
            >
              {t('Share your feedback')} <ArrowRight size={16} />
            </button>
          </motion.div>
          <div className="home-stories__note">
            <span className="home-stories__quote">“</span>
            <p>{t('Your next journey has a story. Help us make the planning part feel just as personal.')}</p>
            <span>{t('A note from Smart Travel')}</span>
          </div>
        </div>
      </section>

      <section className="home-final-cta">
        <div className="home-final-cta__inner">
          <div>
            <p className="eyebrow">{t('The map is only the beginning')}</p>
            <h2>{t('Make room for the journey.')}</h2>
          </div>
          <Link to={isAuthed ? '/trips/new' : '/register'} className="btn-primary home-cta">
            {t('Start Planning')} <ArrowRight size={17} />
          </Link>
        </div>
      </section>
    </div>
  )
}
