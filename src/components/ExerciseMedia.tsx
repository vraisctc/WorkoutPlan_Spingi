import { useState } from 'react'
import { useVideoSrc } from '../lib/hooks'
import type { Exercise } from '../lib/types'
import { cx } from '../lib/util'

interface Props {
  exercise: Exercise
  mediaBase: string
  className?: string
  /** Thumbnails in long lists stay still until hovered/tapped, to save battery. */
  animate?: boolean
}

/** Looping two-frame animation, an uploaded video, or a typographic placeholder. */
export function ExerciseMedia({ exercise, mediaBase, className, animate = true }: Props) {
  const video = useVideoSrc(exercise.video)
  const [failed, setFailed] = useState(false)
  const box = cx('relative overflow-hidden rounded-md bg-[#f4f3ee]', className)

  if (video)
    return (
      <div className={box}>
        <video src={video} className="h-full w-full object-cover" autoPlay={animate} loop muted playsInline preload="metadata" />
      </div>
    )

  if (exercise.frames.length && !failed) {
    const [a, b] = exercise.frames
    return (
      <div className={cx(box, !animate && 'paused')}>
        <img src={mediaBase + a} alt={exercise.name} loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-contain" />
        {b && <img src={mediaBase + b} alt="" aria-hidden loading="lazy" className="frame-b absolute inset-0 h-full w-full object-contain" />}
      </div>
    )
  }

  return (
    <div className={cx('relative flex items-end overflow-hidden rounded-md bg-plate p-2', className)}>
      <span className="font-mono text-[10px] leading-tight uppercase tracking-wider text-faint">
        {exercise.primary[0] ?? exercise.category}
      </span>
    </div>
  )
}
