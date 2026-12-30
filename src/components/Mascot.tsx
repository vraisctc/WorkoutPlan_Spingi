import { useEffect, useRef, useState } from 'react'

type Phase = 'intro' | 'idle' | 'still'

/**
 * The Home mascot window: the guinea pig runs in and waves (intro), then keeps breathing and
 * swaying (idle loop). It is mounted with Home, so coming back to Home plays the intro again.
 * Clips come from `npm run mascot`. With Reduce Motion, in Low Power Mode (iOS refuses autoplay)
 * or offline before the clips were cached, a still waving frame shows instead.
 */
export function Mascot() {
  const [phase, setPhase] = useState<Phase>(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'still' : 'intro'))
  const intro = useRef<HTMLVideoElement>(null)
  const idle = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (phase === 'intro') intro.current?.play().catch(() => setPhase('still'))
    // The video element only asks for byte ranges, which the service worker can't store. One plain
    // fetch per clip puts the whole file in its cache, so the mascot also plays offline next time.
    if (navigator.serviceWorker?.controller && !sessionStorage.getItem('mascot-warm')) {
      sessionStorage.setItem('mascot-warm', '1')
      for (const f of ['intro', 'idle']) fetch(`/mascot/${f}.mp4`).catch(() => {})
    }
    // Only on mount: later phases are driven by the clips' own events.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toIdle = () =>
    idle.current
      ?.play()
      .then(() => setPhase('idle'))
      .catch(() => setPhase('still'))

  const video = 'absolute inset-0 h-full w-full object-cover transition-opacity duration-150'
  return (
    <div aria-hidden className="relative mt-1 mb-4 aspect-[720/326] w-full overflow-hidden rounded-[20px] bg-[#4b4c50]">
      {phase === 'still' ? (
        <img src="/mascot/still.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <video
            ref={intro}
            src="/mascot/intro.mp4"
            className={video}
            muted
            autoPlay
            playsInline
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
            onEnded={toIdle}
            onError={() => setPhase('still')}
          />
          <video
            ref={idle}
            src="/mascot/idle.mp4"
            className={`${video} ${phase === 'idle' ? 'opacity-100' : 'opacity-0'}`}
            muted
            loop
            playsInline
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
          />
        </>
      )}
      {/* Soft inner shade so the grey studio melts into the dark page; no outline. */}
      <span className="pointer-events-none absolute inset-0 rounded-[20px] shadow-[inset_0_0_36px_rgba(8,8,12,0.55)]" />
    </div>
  )
}
