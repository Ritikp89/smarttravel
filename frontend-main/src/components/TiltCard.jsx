import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import clsx from 'clsx'

const SPRING = { stiffness: 220, damping: 22, mass: 0.45 }

export default function TiltCard({ children, className, tilt = 8, ...props }) {
  const reduceMotion = useReducedMotion()
  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [tilt, -tilt]), SPRING)
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-tilt, tilt]), SPRING)

  const handlePointerMove = (event) => {
    if (reduceMotion || event.pointerType === 'touch') return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    pointerX.set((event.clientX - bounds.left) / bounds.width - 0.5)
    pointerY.set((event.clientY - bounds.top) / bounds.height - 0.5)
  }

  const resetTilt = () => {
    pointerX.set(0)
    pointerY.set(0)
  }

  return (
    <motion.div
      {...props}
      className={clsx('transform-gpu', className)}
      style={{
        ...props.style,
        rotateX: reduceMotion ? 0 : rotateX,
        rotateY: reduceMotion ? 0 : rotateY,
        transformPerspective: 900,
        transformStyle: 'preserve-3d',
        willChange: reduceMotion ? undefined : 'transform',
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
    >
      {children}
    </motion.div>
  )
}
