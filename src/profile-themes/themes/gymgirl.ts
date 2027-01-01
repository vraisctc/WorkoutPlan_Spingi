import type { ProfileTheme } from '../types'

/**
 * Gym Girl: blush-pink satin, rounded pill tiles, glossy pink avatar frame, deep berry text,
 * hot pink accent and cherry numbers, a round bold display font, sparkles and hearts up top.
 * Light mode: every accent is a deep shade, so nothing pale pink ever sits on pink.
 */
const gymgirl: ProfileTheme = {
  id: 'gymgirl',
  mode: 'light',
  background: {
    color: '#f7d4de',
    texture: { src: '/themes/gymgirl/satin.webp', size: 'cover' },
    overlay: 'rgba(255, 238, 243, 0.3)',
  },
  colors: {
    surface: 'rgba(255, 255, 255, 0.62)',
    text: '#4a0d2a',
    textDim: '#7a2550',
    button: 'rgba(255, 255, 255, 0.72)',
    accent: '#d81b72',
    onAccent: '#ffffff',
    highlight: '#b3123e',
  },
  fonts: {
    display: {
      family: "'PT Fredoka'",
      fallback: "'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif",
      weight: 700,
      style: 'normal',
      transform: 'none',
      spacing: '0',
      files: [{ url: '/themes/gymgirl/fonts/fredoka-latin-700-normal.woff2', weight: 700 }],
    },
    label: {
      family: "'PT Fredoka'",
      fallback: "'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif",
      weight: 600,
      style: 'normal',
      transform: 'none',
      spacing: '0.01em',
      files: [{ url: '/themes/gymgirl/fonts/fredoka-latin-600-normal.woff2', weight: 600 }],
    },
  },
  shape: { radius: 22, borderWidth: 0, elevation: 'soft' },
  styles: {
    header: 'banner',
    banner: { src: '/themes/gymgirl/banner.svg', height: 56, repeat: false, position: 'right' },
    avatarFrame: 'glossy',
    statTile: 'pill',
    sectionTitle: 'pill',
  },
  accents: [
    { id: 'hot-pink', value: '#d81b72', onAccent: '#ffffff' },
    { id: 'lilac', value: '#7c4dcc', onAccent: '#ffffff' },
    { id: 'peach', value: '#b94a17', onAccent: '#ffffff' },
    { id: 'cherry', value: '#b3123e', onAccent: '#ffffff' },
    { id: 'mint', value: '#0f7d63', onAccent: '#ffffff' },
  ],
}

export default gymgirl
