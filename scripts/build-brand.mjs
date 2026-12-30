// Builds app icons and login artwork from the SPINGI source images. Run: npm run brand
//   assets-src/spingi-wordmark.jpg  wordmark on a dark gradient (1344×756)
//   assets-src/spingi-login.jpg     login card artwork (864×1152)
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'

const WORDMARK = 'assets-src/spingi-wordmark.jpg'
const LOGIN = 'assets-src/spingi-login.jpg'
const BG = '#0b0c10'
mkdirSync('public/icons', { recursive: true })
mkdirSync('public/brand', { recursive: true })

// Find the lettering (plus a margin for the glass glow) and push the dark backdrop to pure black,
// so the crop blends with `screen` onto any dark surface without a visible rectangle.
const { info } = await sharp(WORDMARK).trim({ threshold: 40 }).toBuffer({ resolveWithObject: true })
const meta = await sharp(WORDMARK).metadata()
const pad = 24
const box = {
  left: Math.max(0, -info.trimOffsetLeft - pad),
  top: Math.max(0, -info.trimOffsetTop - pad),
}
box.width = Math.min(meta.width - box.left, info.width + pad * 2)
box.height = Math.min(meta.height - box.top, info.height + pad * 2)
const mark = await sharp(WORDMARK).extract(box).linear(1.28, -62).toBuffer()

const background = (size) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <defs><radialGradient id="g" cx="50%" cy="45%" r="70%">
        <stop offset="0" stop-color="#23252c"/><stop offset="1" stop-color="${BG}"/>
      </radialGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
    </svg>`,
  )

async function icon(size, widthShare, file) {
  const w = Math.round(size * widthShare)
  const art = await sharp(mark).resize({ width: w }).toBuffer()
  await sharp(background(size))
    .composite([{ input: art, gravity: 'center', blend: 'screen' }])
    .png()
    .toFile(`public/icons/${file}`)
}

await icon(180, 0.8, 'apple-touch-icon-180x180.png')
await icon(192, 0.8, 'pwa-192x192.png')
await icon(512, 0.8, 'pwa-512x512.png')
await icon(512, 0.62, 'maskable-icon-512x512.png') // inside the maskable safe zone
await icon(64, 0.9, 'pwa-64x64.png')

await sharp(mark).resize({ width: 960 }).webp({ quality: 86 }).toFile('public/brand/wordmark.webp')
await sharp(LOGIN).resize({ width: 864 }).webp({ quality: 80 }).toFile('public/brand/login.webp')
console.log('Brand assets written to public/icons and public/brand.')
