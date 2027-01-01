import type { ProfileTheme } from '../types'

/**
 * Iron Gym: raw concrete, heavy condensed type, black and yellow. Sharp corners, thick rules
 * instead of cards, big numbers in the accent colour.
 */
const iron: ProfileTheme = {
  id: 'iron',
  mode: 'dark',
  background: {
    color: '#121212',
    texture: { src: '/themes/iron/concrete.webp', size: 256 },
    overlay: 'rgba(12, 12, 12, 0.74)',
  },
  colors: {
    surface: 'rgba(0, 0, 0, 0.55)',
    text: '#f5f5f0',
    textDim: '#c4c4bb',
    button: 'rgba(255, 255, 255, 0.08)',
    accent: '#ffd400',
    onAccent: '#0b0b0b',
    highlight: '#ffd400',
    highlightFollowsAccent: true,
  },
  fonts: {
    display: {
      family: "'PT Anton'",
      fallback: "Impact, 'Arial Narrow Bold', sans-serif",
      weight: 400,
      style: 'normal',
      transform: 'uppercase',
      spacing: '0.02em',
      files: [{ url: '/themes/iron/fonts/anton-latin-400-normal.woff2', weight: 400 }],
    },
    // Barlow Condensed ships with the app: no extra file.
    label: { family: "'Barlow Condensed'", fallback: "'Arial Narrow', sans-serif", weight: 600, style: 'normal', transform: 'uppercase', spacing: '0.14em', files: [] },
  },
  shape: { radius: 0, borderWidth: 3, elevation: 'hard' },
  styles: {
    header: 'banner',
    banner: { src: '/themes/iron/banner.svg', height: 14, repeat: true, position: 'left' },
    avatarFrame: 'square',
    statTile: 'rule',
    sectionTitle: 'bar',
  },
  accents: [
    { id: 'yellow', value: '#ffd400', onAccent: '#0b0b0b' },
    { id: 'orange', value: '#ff7a1a', onAccent: '#0b0b0b' },
    { id: 'steel', value: '#e4e7eb', onAccent: '#0b0b0b' },
    { id: 'red', value: '#ff4436', onAccent: '#0b0b0b' },
  ],
}

export default iron
