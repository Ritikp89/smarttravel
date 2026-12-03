import { Component, Suspense, useCallback, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import clsx from 'clsx'
import { useDeviceCapability } from '../hooks/useDeviceCapability'

function SceneSkeleton3D({ onLoadingChange }) {
  useEffect(() => {
    onLoadingChange(true)
    return () => onLoadingChange(false)
  }, [onLoadingChange])

  return (
    <mesh>
      <icosahedronGeometry args={[0.8, 1]} />
      <meshBasicMaterial color="#E8DCC8" wireframe />
    </mesh>
  )
}

function SceneContent({ children, onReady }) {
  useEffect(() => {
    onReady()
  }, [onReady])

  return children
}

class SceneErrorBoundary extends Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    this.props.onError?.(error)
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children
  }
}

function FallbackView({ image, alt, children, className, statusText = alt, style }) {
  return (
    <div
      className={clsx('relative grid h-full min-h-[12rem] w-full place-items-center overflow-hidden bg-travel-cream', className)}
      style={{ minHeight: 240, ...style }}
    >
      {image ? (
        <img className="absolute inset-0 h-full w-full object-cover" src={image} alt={alt} loading="lazy" decoding="async" />
      ) : children ? (
        children
      ) : (
        <div className="grid h-full min-h-[12rem] w-full place-items-center bg-travel-sand px-6 text-center text-sm text-travel-ink">
          <span>{alt}</span>
        </div>
      )}
      <span className="sr-only" role="status">{statusText}</span>
    </div>
  )
}

function LoadingOverlay({ label }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-travel-cream/80" role="status" aria-label={label}>
      <div className="h-10 w-10 animate-pulse rounded-full border-4 border-travel-sand bg-travel-cream" />
    </div>
  )
}

export function Scene3D({
  children,
  fallback,
  fallbackImage,
  fallbackAlt = '3D scene is unavailable on this device.',
  loadingLabel = 'Loading 3D scene',
  className,
  style,
  camera = { position: [0, 0, 4], fov: 45 },
  onError,
}) {
  const { isReady, canUseWebGL, isLowEnd, isMobile, prefersReducedMotion, is3DSuitable } = useDeviceCapability()
  const [canvasReady, setCanvasReady] = useState(false)
  const [scenePending, setScenePending] = useState(true)
  const [sceneFailed, setSceneFailed] = useState(false)
  const setLoading = useCallback((loading) => setScenePending(loading), [])
  const setReady = useCallback(() => setScenePending(false), [])
  const handleError = useCallback((error) => {
    setSceneFailed(true)
    onError?.(error)
  }, [onError])
  const failedFallback = (
    <div className="relative">
      <FallbackView
        image={fallbackImage}
        alt={fallbackAlt}
        className={className}
        statusText="The 3D scene failed. Showing its fallback instead."
        style={style}
      >
        {fallback}
      </FallbackView>
    </div>
  )

  if (!isReady) {
    return (
      <div className={clsx('relative w-full overflow-hidden', className)} style={{ minHeight: 240, ...style }}>
        <LoadingOverlay label={loadingLabel} />
      </div>
    )
  }

  if (!is3DSuitable) {
    const reason = !canUseWebGL
      ? 'WebGL is unavailable.'
      : isLowEnd
        ? '3D is disabled on this low-end device.'
        : prefersReducedMotion
          ? '3D is disabled by your reduced-motion preference.'
          : fallbackAlt

    return (
      <FallbackView image={fallbackImage} alt={reason} className={className} statusText={`${reason} Showing the 2D fallback.`} style={style}>
        {fallback}
      </FallbackView>
    )
  }

  const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5)

  return (
    <div className={clsx('relative w-full overflow-hidden', className)} style={{ minHeight: 240, ...style }}>
      <SceneErrorBoundary fallback={failedFallback} onError={handleError}>
        {/* Fiber owns scene, renderer, and WebGL-context disposal when Canvas unmounts. */}
        <Canvas
          camera={camera}
          dpr={dpr}
          gl={{ antialias: !isLowEnd, powerPreference: isMobile ? 'low-power' : 'high-performance' }}
          onCreated={() => setCanvasReady(true)}
        >
          <ambientLight intensity={0.7} />
          <directionalLight position={[4, 6, 5]} intensity={1.1} />
          <Suspense fallback={<SceneSkeleton3D onLoadingChange={setLoading} />}>
            <SceneContent onReady={setReady}>{children}</SceneContent>
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>
      {(!canvasReady || scenePending) && !sceneFailed && <LoadingOverlay label={loadingLabel} />}
    </div>
  )
}

export default Scene3D
