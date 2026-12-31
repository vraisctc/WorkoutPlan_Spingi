import { useEffect, useRef, useState } from 'react'

type Phase = 'intro' | 'idle' | 'still'

// Wall then floor, top to bottom, as on the clip's left and right edges (floor starts at ~77%).
const STUDIO = [
  'linear-gradient(to bottom, #464646 0%, #4c4c4c 37%, #4a4d4c 70%, #636566 80%, #858f97 89%, #979b9e 100%) left / 50% 100% no-repeat',
  'linear-gradient(to bottom, #2d3132 0%, #333536 37%, #32383b 70%, #595e5c 80%, #ab9d91 89%, #b3aba2 100%) right / 50% 100% no-repeat',
].join(', ')
const FADE = 'linear-gradient(to right, transparent, #000 16%, #000 84%, transparent)'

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
      for (const f of ['intro', 'idle', 'wave']) fetch(`/mascot/${f}.mp4`).catch(() => {})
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
    // A short, full-width strip. The clip keeps its own shape in the middle; its edges fade into
    // the studio's colours (sampled from the clip's left and right edges), painted on the strip's sides.
    <div aria-hidden className="relative mt-1 mb-4 h-[104px] w-full overflow-hidden rounded-[18px]" style={{ background: STUDIO }}>
      <div className="absolute inset-y-0 left-1/2 aspect-[720/326] h-full -translate-x-1/2" style={{ maskImage: FADE, WebkitMaskImage: FADE }}>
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
      </div>
      {/* Soft inner shade so the grey studio melts into the dark page; no outline. */}
      <span className="pointer-events-none absolute inset-0 rounded-[18px] shadow-[inset_0_0_28px_rgba(8,8,12,0.5)]" />
    </div>
  )
}
