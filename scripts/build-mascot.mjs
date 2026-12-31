// Builds the Home mascot clips from assets-src/mascot.mp4 (1280×720, 24 fps, 8 s):
//   public/mascot/intro.mp4  0–6 s: runs in and waves
//   public/mascot/idle.mp4   6–8 s forward then backward, so it loops with no jump
//   public/mascot/still.webp a waving frame (offline, Low Power Mode, Reduce Motion)
//   public/mascot/wave.mp4   4.25–5.75 s, head and waving arm only, square, forward then backward
//   public/mascot/wave.webp  its still (Reduce Motion), for the workout-complete tile
// The Home clips are cropped to a horizontal band around the character, 720 px wide, no audio.
// Needs ffmpeg on PATH (winget install Gyan.FFmpeg).
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'

const SRC = 'assets-src/mascot.mp4'
const OUT = 'public/mascot'
const WAVE_END = 6 // seconds: the arm is down again here
const CROP = 'crop=1280:580:0:110,scale=720:-2' // 2.2:1 band, head to shadow
const H264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-an']

mkdirSync(OUT, { recursive: true })
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })

ff('-i', SRC, '-t', String(WAVE_END), '-vf', CROP, ...H264, `${OUT}/intro.mp4`)

// Boomerang: forward, then reversed without its first and last frame (they'd repeat at the joins).
ff(
  '-ss', String(WAVE_END), '-i', SRC,
  '-filter_complex', `[0:v]${CROP},split[a][b];[b]reverse,trim=start_frame=1:end_frame=47,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1:a=0[v]`,
  '-map', '[v]', ...H264, `${OUT}/idle.mp4`,
)

ff('-ss', '5', '-i', SRC, '-frames:v', '1', '-vf', CROP, '-c:v', 'libwebp', '-quality', '80', `${OUT}/still.webp`)

// Workout complete: a square bust of the wave, played forward then backward so it loops smoothly.
const WAVE = 'crop=440:440:405:45,scale=320:320'
ff(
  '-ss', '4.25', '-t', '1.5', '-i', SRC,
  '-filter_complex', `[0:v]${WAVE},split[a][b];[b]reverse,trim=start_frame=1:end_frame=35,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1:a=0[v]`,
  '-map', '[v]', ...H264, `${OUT}/wave.mp4`,
)
ff('-ss', '5', '-i', SRC, '-frames:v', '1', '-vf', WAVE, '-c:v', 'libwebp', '-quality', '80', `${OUT}/wave.webp`)

for (const f of ['intro.mp4', 'idle.mp4', 'still.webp', 'wave.mp4', 'wave.webp']) console.log(f, Math.round(statSync(`${OUT}/${f}`).size / 1024), 'KB')
