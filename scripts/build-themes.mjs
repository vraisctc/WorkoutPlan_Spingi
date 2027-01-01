// Builds the Profile theme assets into public/themes/<id>/. Run: npm run themes
//   - textures: generated from SVG noise (no third-party images, nothing to license), WebP ≤ 150 KB
//   - fonts: the latin woff2 files of the theme fonts (SIL OFL), copied from @fontsource, plus the licence
// Banners (banner.svg) are hand-written and live in public/themes/<id>/ already.
// These files are NOT precached by the service worker: they are cached the first time a theme is used.
import { copyFileSync, mkdirSync, statSync } from 'node:fs'
import sharp from 'sharp'

const MAX_BYTES = 150 * 1024
const out = (id) => {
  const dir = `public/themes/${id}`
  mkdirSync(`${dir}/fonts`, { recursive: true })
  return dir
}

async function texture(svg, file, crop) {
  let img = sharp(Buffer.from(svg))
  // Lighting filters smear at the canvas edge: render larger, keep the middle.
  if (crop) img = sharp(await img.png().toBuffer()).extract(crop)
  await img.webp({ quality: 62, effort: 6 }).toFile(file)
  const size = statSync(file).size
  console.log(`${file}  ${(size / 1024).toFixed(0)} KB`)
  if (size > MAX_BYTES) throw new Error(`${file} is over 150 KB`)
}

function fonts(id, pkg, files) {
  const dir = out(id)
  for (const f of files) copyFileSync(`node_modules/@fontsource/${pkg}/files/${f}`, `${dir}/fonts/${f}`)
  copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${dir}/fonts/LICENSE-${pkg}.txt`)
}

// ───────── Iron Gym: raw concrete, a seamless 512px tile ─────────
// Fine grain + slow blotches, greyscale, with a few darker pits.
const concrete = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <filter id="f" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="7" stitchTiles="stitch" result="grain"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="3" stitchTiles="stitch" result="blotch"/>
    <feComposite in="grain" in2="blotch" operator="arithmetic" k1="0" k2="0.45" k3="0.75" k4="-0.18" result="mix"/>
    <feColorMatrix in="mix" type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 1" result="grey"/>
    <feComponentTransfer in="grey"><feFuncR type="linear" slope="0.9" intercept="0.02"/><feFuncG type="linear" slope="0.9" intercept="0.02"/><feFuncB type="linear" slope="0.92" intercept="0.03"/></feComponentTransfer>
  </filter>
  <rect width="512" height="512" filter="url(#f)"/>
</svg>`

// ───────── Gym Girl: blush-pink satin, soft folds catching the light ─────────
const satin = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fbe3ea"/><stop offset="0.55" stop-color="#f6d2dc"/><stop offset="1" stop-color="#f2c6d3"/>
    </linearGradient>
    <filter id="f" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0022 0.006" numOctaves="2" seed="11" result="n"/>
      <feGaussianBlur in="n" stdDeviation="6" result="b"/>
      <feSpecularLighting in="b" surfaceScale="22" specularConstant="1.1" specularExponent="16" lighting-color="#fff6f8" result="s">
        <feDistantLight azimuth="235" elevation="38"/>
      </feSpecularLighting>
      <feComposite in="s" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0.5" k3="1" k4="-0.04"/>
    </filter>
  </defs>
  <rect width="1000" height="1500" fill="url(#g)" filter="url(#f)"/>
</svg>`

await texture(concrete, `${out('iron')}/concrete.webp`)
await texture(satin, `${out('gymgirl')}/satin.webp`, { left: 50, top: 50, width: 900, height: 1400 })
fonts('iron', 'anton', ['anton-latin-400-normal.woff2'])
fonts('gymgirl', 'fredoka', ['fredoka-latin-600-normal.woff2', 'fredoka-latin-700-normal.woff2'])
console.log('done')
