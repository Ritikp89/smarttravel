import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line, OrbitControls, useTexture } from '@react-three/drei'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import * as THREE from 'three'
import { ArrowUpRight, MapPin, RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { convertCurrency, normalizeCurrency } from '../../services/currency'
import { money } from '../ui'

const earthTexture = '/earth-blue-marble.png'

function globePoint(coordinates, radius = 1) {
  const lat = (Number(coordinates.lat) * Math.PI) / 180
  const lng = (Number(coordinates.lng) * Math.PI) / 180
  return new THREE.Vector3(
    -radius * Math.cos(lat) * Math.cos(lng),
    radius * Math.sin(lat),
    radius * Math.cos(lat) * Math.sin(lng)
  )
}

function EarthSurface() {
  const loadedTexture = useTexture(earthTexture)
  const texture = useMemo(() => {
    const copy = loadedTexture.clone()
    copy.colorSpace = THREE.SRGBColorSpace
    copy.needsUpdate = true
    return copy
  }, [loadedTexture])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <mesh>
      <sphereGeometry args={[1, 64, 64]} />
      <meshStandardMaterial map={texture} roughness={0.96} metalness={0.02} />
    </mesh>
  )
}

function Atmosphere() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-viewPosition.xyz);
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float glow = pow(1.0 - max(dot(vNormal, vView), 0.0), 3.0);
        gl_FragColor = vec4(0.40, 0.70, 0.76, glow * 0.62);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  }), [])

  return (
    <mesh scale={1.055}>
      <sphereGeometry args={[1, 48, 48]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}

function DestinationMarker({ destination, selected, onSelect }) {
  const point = useMemo(() => globePoint(destination.coordinates, 1.012), [destination.coordinates])

  return (
    <group position={point}>
      <mesh
        onClick={(event) => {
          event.stopPropagation()
          onSelect(destination)
        }}
      >
        <sphereGeometry args={[selected ? 0.03 : 0.023, 16, 16]} />
        <meshStandardMaterial
          color={selected ? '#f5c984' : '#dc7756'}
          emissive={selected ? '#f0a66f' : '#b95538'}
          emissiveIntensity={selected ? 1.2 : 0.7}
          roughness={0.35}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.052, 16, 16]} />
        <meshBasicMaterial color="#edaa83" transparent opacity={selected ? 0.2 : 0.12} />
      </mesh>
    </group>
  )
}

function FlightRoute({ from, to, offset = 0, animated }) {
  const flight = useRef(null)
  const curve = useMemo(() => {
    const start = globePoint(from.coordinates, 1.018)
    const end = globePoint(to.coordinates, 1.018)
    const mid = start.clone().add(end).normalize().multiplyScalar(1.28)
    return new THREE.QuadraticBezierCurve3(start, mid, end)
  }, [from.coordinates, to.coordinates])
  const points = useMemo(() => curve.getPoints(56), [curve])

  useFrame(({ clock }) => {
    if (!animated || !flight.current) return
    const progress = (clock.getElapsedTime() * 0.11 + offset) % 1
    flight.current.position.copy(curve.getPointAt(progress))
  })

  return (
    <>
      <Line points={points} color="#f0a887" lineWidth={1.15} transparent opacity={0.62} />
      <mesh ref={flight}>
        <sphereGeometry args={[0.012, 10, 10]} />
        <meshBasicMaterial color="#ffe1b5" toneMapped={false} />
      </mesh>
    </>
  )
}

function GlobeScene({ destinations, selected, onSelect, reducedMotion, mobile }) {
  const controls = useRef(null)
  const invalidate = useThree((state) => state.invalidate)
  const focusPoint = useMemo(
    () => selected?.coordinates ? globePoint(selected.coordinates, 0.26) : new THREE.Vector3(),
    [selected]
  )

  useFrame((_, delta) => {
    if (!controls.current) return
    if (reducedMotion) {
      controls.current.target.copy(focusPoint)
      controls.current.update()
      return
    }
    controls.current.target.lerp(focusPoint, Math.min(1, delta * 2.4))
    controls.current.update()
    if (controls.current.target.distanceToSquared(focusPoint) > 0.0001) invalidate()
  })

  return (
    <>
      <ambientLight intensity={1.15} />
      <directionalLight position={[3, 2, 4]} intensity={2.2} />
      <pointLight position={[-3, -1, -3]} intensity={0.45} color="#87c7d4" />
      <Suspense fallback={<mesh><sphereGeometry args={[1, 32, 32]} /><meshStandardMaterial color="#315a68" /></mesh>}>
        <EarthSurface />
        <Atmosphere />
        {destinations.slice(1).map((destination, index) => (
          <FlightRoute
            key={`${destinations[0]._id}-${destination._id}`}
            from={destinations[0]}
            to={destination}
            offset={index * 0.37}
            animated={!mobile && !reducedMotion}
          />
        ))}
        {destinations.map((destination) => (
          <DestinationMarker
            key={destination._id}
            destination={destination}
            selected={selected?._id === destination._id}
            onSelect={onSelect}
          />
        ))}
      </Suspense>
      <OrbitControls
        ref={controls}
        enablePan={false}
        enableZoom
        minDistance={2.25}
        maxDistance={4.25}
        autoRotate={!selected && !reducedMotion && !mobile}
        autoRotateSpeed={0.28}
        enableDamping
        dampingFactor={0.06}
      />
    </>
  )
}

function GlobeFallback() {
  return (
    <div
      className="globe-fallback"
      role="img"
      aria-label="Earth from NASA's Blue Marble satellite imagery"
      style={{ backgroundImage: `url(${earthTexture})` }}
    >
      <span className="globe-fallback__halo" />
    </div>
  )
}

export default function TravelGlobe({ destinations = [] }) {
  const prefersReducedMotion = useReducedMotion()
  const { user } = useAuth()
  const { locale, t } = useLanguage()
  const [selected, setSelected] = useState(null)
  const validDestinations = useMemo(
    () => destinations.filter((destination) =>
      Number.isFinite(Number(destination.coordinates?.lat))
      && Number.isFinite(Number(destination.coordinates?.lng))
    ),
    [destinations]
  )
  const currency = normalizeCurrency(user?.preferences?.currency)
  const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches
  const lowMotion = Boolean(prefersReducedMotion || mobile)

  return (
    <div className="globe-experience" aria-label={t('Interactive globe of featured destinations')}>
      <div className="globe-stage">
        <div className="globe-stage__halo" aria-hidden="true" />
        <Canvas
          camera={{ position: [0, 0, 3.15], fov: 40 }}
          dpr={mobile ? 1 : [1, 1.5]}
          frameloop={lowMotion ? 'demand' : 'always'}
          gl={{ antialias: !mobile, alpha: true, powerPreference: 'low-power' }}
          fallback={<GlobeFallback />}
          aria-label={t('Drag to rotate, scroll to zoom, or select a destination')}
        >
          <GlobeScene
            destinations={validDestinations}
            selected={selected}
            onSelect={setSelected}
            reducedMotion={Boolean(prefersReducedMotion)}
            mobile={mobile}
          />
        </Canvas>
        <div className="globe-stage__caption">
          <span><span className="globe-status-dot" /> {t('A world of possibilities')}</span>
          <span>{t('Drag to explore')}</span>
        </div>
        {validDestinations.length > 1 && (
          <div className="globe-stage__routes" aria-hidden="true">
            <span className="globe-route-dot" />
            <span>{t('Featured routes')}</span>
          </div>
        )}
      </div>

      <div className="globe-destination-picker" aria-label={t('Featured destinations')}>
        {validDestinations.map((destination) => (
          <button
            key={destination._id}
            type="button"
            aria-pressed={selected?._id === destination._id}
            onClick={() => setSelected(destination)}
            className={selected?._id === destination._id ? 'globe-place globe-place--active' : 'globe-place'}
          >
            <MapPin size={13} aria-hidden="true" />
            {destination.name}
          </button>
        ))}
        {validDestinations.length === 0 && (
          <span className="globe-place-note">{t('Featured destinations appear here when the catalog is available.')}</span>
        )}
      </div>

      {selected && (
        <motion.div
          className="globe-selection"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          aria-live="polite"
        >
          <div>
            <p className="globe-selection__country">{selected.country}</p>
            <p className="globe-selection__name">{selected.name}</p>
            {selected.dailyCost?.mid != null && (
              <p className="globe-selection__cost">
                ~{money(convertCurrency(selected.dailyCost.mid, currency), currency, locale)} {t('per person per day')}
              </p>
            )}
          </div>
          <Link to={`/explore/${selected.slug || selected._id}`} className="globe-selection__link">
            {t('Discover')} <ArrowUpRight size={15} />
          </Link>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="globe-selection__close"
            aria-label={t('Clear selected destination')}
          >
            <RotateCcw size={14} />
          </button>
        </motion.div>
      )}

      <p className="globe-credit">{t('Earth imagery: NASA / Goddard Space Flight Center')}</p>
    </div>
  )
}
