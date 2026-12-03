import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float, Line, OrbitControls, useTexture } from '@react-three/drei'
import { ArrowUpRight, MapPin, RotateCcw } from 'lucide-react'
import { useReducedMotion, motion } from 'framer-motion'
import * as THREE from 'three'
import { Link } from 'react-router-dom'
import Scene3D from '../Scene3D'
import { useDeviceCapability } from '../../hooks/useDeviceCapability'
import { useLanguage } from '../../context/LanguageContext'
import './home-3d.css'

const EARTH_TEXTURE = '/earth-blue-marble-home.webp'

function globePoint(coordinates, radius = 1) {
  const latitude = (Number(coordinates.lat) * Math.PI) / 180
  const longitude = (Number(coordinates.lng) * Math.PI) / 180

  return new THREE.Vector3(
    -radius * Math.cos(latitude) * Math.cos(longitude),
    radius * Math.sin(latitude),
    radius * Math.cos(latitude) * Math.sin(longitude)
  )
}

function Earth() {
  const loadedTexture = useTexture(EARTH_TEXTURE)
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
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function FlightArc({ from, to, index, reducedMotion }) {
  const flight = useRef(null)
  const curve = useMemo(() => {
    const start = globePoint(from.coordinates, 1.015)
    const end = globePoint(to.coordinates, 1.015)
    const control = start.clone().add(end).normalize().multiplyScalar(1.25)
    return new THREE.QuadraticBezierCurve3(start, control, end)
  }, [from.coordinates, to.coordinates])
  const points = useMemo(() => curve.getPoints(48), [curve])

  useFrame(({ clock }) => {
    if (reducedMotion || !flight.current) return
    const progress = (clock.elapsedTime * 0.075 + index * 0.19) % 1
    flight.current.position.copy(curve.getPointAt(progress))
  })

  return (
    <>
      <Line points={points} color="#C65D3B" lineWidth={1.25} transparent opacity={0.64} />
      <mesh ref={flight}>
        <sphereGeometry args={[0.014, 10, 10]} />
        <meshBasicMaterial color="#FFD3A6" toneMapped={false} />
      </mesh>
    </>
  )
}

function DestinationMarker({ destination, selected, onSelect }) {
  const position = useMemo(() => globePoint(destination.coordinates, 1.018), [destination.coordinates])

  return (
    <group position={position}>
      <mesh
        onClick={(event) => {
          event.stopPropagation()
          onSelect(destination)
        }}
      >
        <sphereGeometry args={[selected ? 0.032 : 0.024, 16, 16]} />
        <meshStandardMaterial
          color="#C65D3B"
          emissive="#C65D3B"
          emissiveIntensity={selected ? 1.6 : 1}
          roughness={0.32}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.055, 16, 16]} />
        <meshBasicMaterial color="#E88B69" transparent opacity={selected ? 0.24 : 0.13} />
      </mesh>
    </group>
  )
}

function PlaneModel() {
  return (
    <group rotation={[0.15, 0.2, -0.5]} scale={0.72}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.035, 0.035, 0.42, 10]} />
        <meshStandardMaterial color="#F5EFE6" metalness={0.24} roughness={0.38} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.34, 0.025, 0.14]} />
        <meshStandardMaterial color="#E8DCC8" metalness={0.12} roughness={0.42} />
      </mesh>
      <mesh position={[-0.16, 0, 0]}>
        <boxGeometry args={[0.1, 0.022, 0.08]} />
        <meshStandardMaterial color="#C65D3B" roughness={0.4} />
      </mesh>
      <mesh position={[0.19, 0, 0]}>
        <coneGeometry args={[0.035, 0.09, 8]} />
        <meshStandardMaterial color="#C65D3B" roughness={0.35} />
      </mesh>
    </group>
  )
}

function SuitcaseModel() {
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.23, 0.31, 0.1]} />
        <meshStandardMaterial color="#C65D3B" roughness={0.42} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[0.11, 0.025, 0.045]} />
        <meshStandardMaterial color="#E8DCC8" metalness={0.28} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.135, 0]}>
        <boxGeometry args={[0.025, 0.07, 0.025]} />
        <meshStandardMaterial color="#E8DCC8" metalness={0.28} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.052]}>
        <boxGeometry args={[0.018, 0.23, 0.008]} />
        <meshStandardMaterial color="#E8DCC8" metalness={0.24} roughness={0.38} />
      </mesh>
    </group>
  )
}

function CompassModel() {
  return (
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh>
        <cylinderGeometry args={[0.16, 0.16, 0.045, 32]} />
        <meshStandardMaterial color="#E8DCC8" metalness={0.58} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.025, 0.04]}>
        <coneGeometry args={[0.045, 0.16, 3]} />
        <meshStandardMaterial color="#C65D3B" metalness={0.12} roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.045, 0.04]} rotation={[0, 0, Math.PI]}>
        <coneGeometry args={[0.035, 0.12, 3]} />
        <meshStandardMaterial color="#F5EFE6" metalness={0.08} roughness={0.35} />
      </mesh>
    </group>
  )
}

function PassportModel() {
  return (
    <group rotation={[0.08, -0.18, -0.12]}>
      <mesh>
        <boxGeometry args={[0.22, 0.3, 0.035]} />
        <meshStandardMaterial color="#55705B" roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.025, 0.02]}>
        <torusGeometry args={[0.045, 0.004, 6, 24]} />
        <meshStandardMaterial color="#E8C994" metalness={0.45} roughness={0.32} />
      </mesh>
      <mesh position={[0, -0.015, 0.02]}>
        <boxGeometry args={[0.12, 0.008, 0.004]} />
        <meshStandardMaterial color="#E8C994" metalness={0.4} roughness={0.34} />
      </mesh>
    </group>
  )
}

function FloatingTravelObjects({ reducedMotion }) {
  const objects = useRef(null)
  const pointer = useRef({ x: 0, y: 0 })
  const scroll = useRef(0)

  useEffect(() => {
    if (reducedMotion) return undefined

    const handlePointer = (event) => {
      if (event.pointerType === 'touch') return
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1
      pointer.current.y = (event.clientY / window.innerHeight) * 2 - 1
    }
    const handleScroll = () => {
      scroll.current = Math.min(1, window.scrollY / Math.max(window.innerHeight * 1.5, 1))
    }

    handleScroll()
    window.addEventListener('pointermove', handlePointer, { passive: true })
    window.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      window.removeEventListener('pointermove', handlePointer)
      window.removeEventListener('scroll', handleScroll)
    }
  }, [reducedMotion])

  useFrame((_, delta) => {
    if (!objects.current || reducedMotion) return
    const blend = Math.min(1, delta * 2.2)
    const { x, y } = pointer.current
    objects.current.rotation.x += (y * 0.055 - objects.current.rotation.x) * blend
    objects.current.rotation.y += (x * 0.09 - objects.current.rotation.y) * blend
    objects.current.position.x += (x * 0.035 - objects.current.position.x) * blend
    objects.current.position.y += ((y * 0.025 - scroll.current * 0.08) - objects.current.position.y) * blend
  })

  return (
    <group ref={objects}>
      <Float speed={0.7} rotationIntensity={0.12} floatIntensity={0.22}>
        <group position={[-0.58, 0.68, 0.96]} scale={0.54}><PlaneModel /></group>
      </Float>
      <Float speed={0.85} rotationIntensity={0.1} floatIntensity={0.24}>
        <group position={[0.59, -0.6, 0.96]} rotation={[0.12, 0.25, -0.08]} scale={0.54}><SuitcaseModel /></group>
      </Float>
      <Float speed={0.65} rotationIntensity={0.14} floatIntensity={0.2}>
        <group position={[0.59, 0.66, 0.96]} scale={0.54}><CompassModel /></group>
      </Float>
      <Float speed={0.8} rotationIntensity={0.1} floatIntensity={0.23}>
        <group position={[-0.58, -0.65, 0.96]} scale={0.54}><PassportModel /></group>
      </Float>
    </group>
  )
}

function HomeEarthScene({ destinations, selected, onSelect, reducedMotion }) {
  return (
    <>
      <directionalLight position={[3, 2, 4]} intensity={1.35} />
      <pointLight position={[-3, -1, -3]} intensity={0.38} color="#9BCBC6" />
      <group rotation={[0, Math.PI / 2, 0]}>
        <Earth />
        {destinations.slice(1).map((destination, index) => (
          <FlightArc
            key={`${destinations[0]._id}-${destination._id}`}
            from={destinations[0]}
            to={destination}
            index={index}
            reducedMotion={reducedMotion}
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
      </group>
      <mesh scale={1.055}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshBasicMaterial color="#83B8B3" side={THREE.BackSide} transparent opacity={0.18} />
      </mesh>
      <FloatingTravelObjects reducedMotion={reducedMotion} />
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.055}
        autoRotate={!reducedMotion}
        autoRotateSpeed={0.22}
      />
    </>
  )
}

export default function HomeGlobe({ destinations = [] }) {
  const { t } = useLanguage()
  const { isMobile } = useDeviceCapability()
  const reduceMotion = Boolean(useReducedMotion())
  const [selected, setSelected] = useState(null)
  const validDestinations = useMemo(
    () => destinations.filter((destination) => {
      const { lat, lng } = destination.coordinates || {}
      return lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    }).slice(0, 6),
    [destinations]
  )

  return (
    <div className="home-globe" role="region" aria-label={t('Interactive globe of featured destinations')}>
      <div className="home-globe__stage">
        <div className="home-globe__glow" aria-hidden="true" />
        <Scene3D
          className="home-globe__canvas"
          style={{ height: '100%', minHeight: 0 }}
          camera={{ position: [0, 0, isMobile ? 3.9 : 3.25], fov: 40 }}
          fallbackImage={EARTH_TEXTURE}
          fallbackAlt={t('Earth preview. The interactive globe is unavailable on this device.')}
          loadingLabel={t('Loading the interactive globe')}
        >
          <HomeEarthScene
            destinations={validDestinations}
            selected={selected}
            onSelect={setSelected}
            reducedMotion={reduceMotion}
          />
        </Scene3D>
        <div className="home-globe__hint" aria-hidden="true">
          <span><span className="home-globe__status" /> {t('A world of possibilities')}</span>
          <span>{t('Drag to explore')}</span>
        </div>
      </div>

      <div className="home-globe__destinations" role="group" aria-label={t('Featured destinations')}>
        {validDestinations.length ? validDestinations.map((destination) => (
          <button
            key={destination._id}
            type="button"
            className={selected?._id === destination._id ? 'home-globe__place is-active' : 'home-globe__place'}
            aria-pressed={selected?._id === destination._id}
            onClick={() => setSelected(destination)}
          >
            <MapPin size={13} aria-hidden="true" />
            {destination.name}
          </button>
        )) : (
          <span className="home-globe__empty">{t('Featured destinations appear here when the catalog is available.')}</span>
        )}
      </div>

      {selected && (
        <motion.div
          className="home-globe__selection"
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.22 }}
          aria-live="polite"
        >
          <div>
            <p className="home-globe__country">{selected.country}</p>
            <p className="home-globe__name">{selected.name}</p>
          </div>
          <Link to={`/explore/${selected.slug || selected._id}`} className="home-globe__discover">
            {t('Discover')} <ArrowUpRight size={15} />
          </Link>
          <button
            type="button"
            className="home-globe__clear"
            onClick={() => setSelected(null)}
            aria-label={t('Clear selected destination')}
          >
            <RotateCcw size={14} />
          </button>
        </motion.div>
      )}
    </div>
  )
}
