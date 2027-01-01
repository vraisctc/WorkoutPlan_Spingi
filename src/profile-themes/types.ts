// Profile themes: how a Profile looks (Profile, its History and /u/:id only). A theme is plain data,
// one file per theme in ./themes/, checked by `parseTheme` when it loads. See README "Adding a profile theme".

/** A colour: `#rrggbb` or `rgba(r, g, b, a)`. */
export type Color = string

export interface FontFile {
  /** `/themes/<id>/fonts/<file>.woff2` */
  url: string
  weight: number
  style?: 'normal' | 'italic'
}

export interface FontSpec {
  /** CSS family name. Use a theme-specific name for bundled files (e.g. "PT Anton"). */
  family: string
  /** Used until the files load, and if they fail. */
  fallback: string
  weight: number
  style: 'normal' | 'italic'
  transform: 'none' | 'uppercase'
  /** CSS letter-spacing, e.g. "0.02em". */
  spacing: string
  /** woff2 files to load; none for fonts the app already ships (Barlow Condensed) or system fonts. */
  files: FontFile[]
}

export interface Accent {
  /** [a-z0-9-], stored in profiles.theme_accent. Its name is the i18n key `accent.<id>`. */
  id: string
  /** The accent as a flat colour: what contrast is tested against. */
  value: Color
  /** Text and icons drawn on the accent. */
  onAccent: Color
  /** Optional gradient fill (2–3 stops, each tested against `onAccent`). */
  stops?: Color[]
}

export type Elevation = 'none' | 'soft' | 'hard'
export type HeaderStyle = 'plain' | 'rule' | 'banner'
export type AvatarFrame = 'none' | 'square' | 'glossy'
export type StatTile = 'glass' | 'rule' | 'pill'
export type SectionTitle = 'label' | 'bar' | 'pill'

export interface ProfileTheme {
  /** Same as the file name; stored in profiles.theme. Its name is the i18n key `theme.<id>`. */
  id: string
  /** Every theme is single-mode. Light themes get a dark scrim under the (always dark) nav. */
  mode: 'dark' | 'light'
  background: {
    color: Color
    /** Curated texture under `/themes/<id>/` (WebP, ≤ 150 KB): `cover` or a tile size in px. */
    texture?: { src: string; size: 'cover' | number }
    /** Laid over the texture so text stays readable. */
    overlay: Color
  }
  colors: {
    /** Cards and tiles, as a flat colour (composited over the background for contrast tests). */
    surface: Color
    text: Color
    textDim: Color
    /** Neutral buttons (share link, customise). */
    button: Color
    /** Default accent (must be `accents[0]`). */
    accent: Color
    onAccent: Color
    /** The big numbers. */
    highlight: Color
    /** The big numbers take the chosen accent instead of `highlight`. */
    highlightFollowsAccent?: boolean
  }
  fonts: { display: FontSpec; label: FontSpec }
  shape: {
    /** Corner radius of cards, px. */
    radius: number
    /** Rules and frames, px. */
    borderWidth: number
    elevation: Elevation
    /** Frosted glass surfaces (Clean Minimal). */
    blur?: boolean
  }
  styles: {
    header: HeaderStyle
    /** For header 'banner': decorative strip above the header (SVG/WebP under `/themes/<id>/`). */
    banner?: { src: string; height: number; repeat: boolean; position: 'left' | 'center' | 'right' }
    avatarFrame: AvatarFrame
    statTile: StatTile
    sectionTitle: SectionTitle
  }
  /** 4–5 pre-validated accents; the first is the default. */
  accents: Accent[]
  /** Reserved for later (e.g. "10 workouts done"). Everything is unlocked in v1. */
  unlockCondition?: string
}

/** A theme with the chosen accent applied: what the provider renders. */
export interface ResolvedTheme {
  theme: ProfileTheme
  accent: Accent
}
