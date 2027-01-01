import type { ProfileTheme } from '../types'

/**
 * Clean Minimal (default): the base SPINGI look. Dark glass over the brand glows, Barlow Condensed
 * (already in the app), no textures or font files: it adds no weight.
 */
const clean: ProfileTheme = {
  id: 'clean',
  mode: 'dark',
  // No texture: the provider leaves the app's own background (ink + brand glows) showing.
  background: { color: '#07080c', overlay: 'rgba(0, 0, 0, 0)' },
  colors: {
    // .glass over ink, flattened for the contrast test (the page renders the real glass).
    surface: 'rgba(255, 255, 255, 0.06)',
    text: '#f3f4f8',
    textDim: '#a6abb8',
    button: 'rgba(255, 255, 255, 0.09)',
    accent: '#b23cff',
    onAccent: '#07080c',
    highlight: '#f3f4f8',
  },
  fonts: {
    display: { family: "'Barlow Condensed'", fallback: "'Arial Narrow', sans-serif", weight: 700, style: 'italic', transform: 'uppercase', spacing: '0.01em', files: [] },
    label: { family: "'Barlow Condensed'", fallback: "'Arial Narrow', sans-serif", weight: 600, style: 'normal', transform: 'uppercase', spacing: '0.06em', files: [] },
  },
  shape: { radius: 12, borderWidth: 0, elevation: 'soft', blur: true },
  styles: { header: 'plain', avatarFrame: 'none', statTile: 'glass', sectionTitle: 'label' },
  accents: [
    // The brand gradient itself. Ink text on it: white on these colours stays under 4.5:1.
    { id: 'brand', value: '#b23cff', onAccent: '#07080c', stops: ['#ff3b4e', '#b23cff', '#3d6bff'] },
    { id: 'blue', value: '#5b82ff', onAccent: '#07080c' },
    { id: 'red', value: '#ff4d5e', onAccent: '#07080c' },
    { id: 'violet', value: '#b068ff', onAccent: '#07080c' },
  ],
}

export default clean
