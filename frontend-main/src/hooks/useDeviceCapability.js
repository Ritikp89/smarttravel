import { useEffect, useState } from 'react'

function supportsWebGL() {
  if (typeof document === 'undefined') return false

  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl')
    if (!context) return false

    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

function getHardwareCapability(isMobile) {
  const memory = Number(navigator.deviceMemory)
  const cores = Number(navigator.hardwareConcurrency)
  const lowMemory = Number.isFinite(memory) && memory > 0 && memory <= 2
  const fewCores = Number.isFinite(cores) && cores > 0 && cores <= 2
  const modestMobile = isMobile && memory > 0 && memory <= 4 && cores > 0 && cores <= 4

  return lowMemory || fewCores || modestMobile
}

export function useDeviceCapability() {
  const [capability, setCapability] = useState({
    isReady: false,
    canUseWebGL: false,
    isLowEnd: false,
    isMobile: false,
    prefersReducedMotion: false,
    is3DSuitable: false,
  })

  useEffect(() => {
    const mobileQuery = window.matchMedia?.('(max-width: 767px)')
    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const mobileHint = navigator.userAgentData?.mobile === true
    const canUseWebGL = supportsWebGL()

    const updateCapability = () => {
      const isMobile = mobileHint || Boolean(mobileQuery?.matches)
      const isLowEnd = getHardwareCapability(isMobile)
      const prefersReducedMotion = Boolean(reducedMotionQuery?.matches)

      setCapability({
        isReady: true,
        canUseWebGL,
        isLowEnd,
        isMobile,
        prefersReducedMotion,
        is3DSuitable: canUseWebGL && !isLowEnd && !prefersReducedMotion,
      })
    }

    updateCapability()
    mobileQuery?.addEventListener?.('change', updateCapability)
    reducedMotionQuery?.addEventListener?.('change', updateCapability)

    return () => {
      mobileQuery?.removeEventListener?.('change', updateCapability)
      reducedMotionQuery?.removeEventListener?.('change', updateCapability)
    }
  }, [])

  return capability
}
