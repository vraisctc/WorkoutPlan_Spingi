import { useState } from 'react'
import { useExercises, useVideoSrc } from '../lib/hooks'
import type { Exercise } from '../lib/types'
import { cx } from '../lib/util'

interface Props {
  exercise: Exercise
  className?: string
  /** `thumb`: static 160px image for lists (fast). `full`: the animation. */
  variant?: 'thumb' | 'full'
}

/**
 * Exercise demo. Order of preference: uploaded video → animated GIF → two-photo loop → still.
 * Lists use pre-built thumbnails so a page of results costs ~5 KB per row instead of a GIF.
 */
export function ExerciseMedia({ exercise, className, variant = 'full' }: Props) {
  const { mediaBase, gifBase } = useExercises()
  const video = useVideoSrc(exercise.video)
  const [failed, setFailed] = useState(false)
  const box = cx('relative overflow-hidden bg-white', variant === 'thumb' ? 'rounded-[12px]' : 'rounded-[16px]', className)
  const img = 'absolute inset-0 h-full w-full object-contain'

  if (variant === 'thumb') {
    if (exercise.thumb && !failed)
      return (
        <div className={box}>
          <img src={exercise.thumb} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className={img} />
        </div>
      )
    if (video)
      return (
        <div className={box}>
          <video src={video} className="h-full w-full object-cover" muted playsInline preload="metadata" />
        </div>
      )
    return <Placeholder exercise={exercise} className={className} />
  }

  if (video)
    return (
      <div className={box}>
        <video src={video} className="h-full w-full object-cover" autoPlay loop muted playsInline preload="metadata" />
      </div>
    )
  if (exercise.gif && !failed)
    return (
      <div className={box}>
        {exercise.thumb && <img src={exercise.thumb} alt="" aria-hidden className={cx(img, 'blur-[1px]')} />}
        <img src={gifBase + exercise.gif} alt={exercise.name} decoding="async" onError={() => setFailed(true)} className={img} />
      </div>
    )
  if (exercise.frames.length) {
    const [a, b] = exercise.frames
    return (
      <div className={box}>
        <img src={mediaBase + a} alt={exercise.name} className={img} />
        {b && <img src={mediaBase + b} alt="" aria-hidden className={cx(img, 'frame-b')} />}
      </div>
    )
  }
  return <Placeholder exercise={exercise} className={className} />
}

function Placeholder({ exercise, className }: { exercise: Exercise; className?: string }) {
  return (
    <div className={cx('glass relative flex items-end overflow-hidden rounded-[12px] p-2', className)}>
      <span className="font-label text-[12px] leading-tight tracking-wider text-faint uppercase">{exercise.primary[0] ?? exercise.category}</span>
    </div>
  )
}
