export const SHAPES = ['rounded', 'drawn', 'cloud', 'burst', 'note', 'speech'] as const
export const OUTLINES = ['solid', 'dashed', 'double', 'thick'] as const
export const FONTS = ['plain', 'serif', 'rounded', 'hand'] as const
export const SIZES = ['small', 'medium', 'large'] as const
export const ALIGNS = ['left', 'centre'] as const
export const STICKERS = ['⭐', '🚀', '💡', '🎉', '🔥', '❤️', '👍', '👀', '🌈', '☕', '🎯', '🐝'] as const

export type Shape = (typeof SHAPES)[number]
export interface BubbleStyle {
  shape: Shape
  outline: (typeof OUTLINES)[number]
  font: (typeof FONTS)[number]
  size: (typeof SIZES)[number]
  align: (typeof ALIGNS)[number]
  sticker: string
}
export const DEFAULT_STYLE: BubbleStyle = { shape: 'rounded', outline: 'solid', font: 'plain', size: 'medium', align: 'left', sticker: '' }

const allowed: { [K in keyof BubbleStyle]: readonly string[] } = {
  shape: SHAPES, outline: OUTLINES, font: FONTS, size: SIZES, align: ALIGNS, sticker: ['', ...STICKERS],
}
/** Anything unknown, for example from a newer version, falls back to the default look. */
export function readStyle(raw: unknown): BubbleStyle {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: Record<string, string> = { ...DEFAULT_STYLE }
  for (const key of Object.keys(allowed) as (keyof BubbleStyle)[]) {
    const value = source[key]
    if (typeof value === 'string' && allowed[key].includes(value)) out[key] = value
  }
  return out as unknown as BubbleStyle
}

/** Ink is used for the outline and label. Each has at least 4.5:1 contrast on its own fill and on white. */
export const CATEGORY_COLOURS = {
  teal: { ink: '#0b6b6b', fill: '#e4f5f4' },
  green: { ink: '#2a6b2f', fill: '#e8f5e6' },
  amber: { ink: '#7a5400', fill: '#fdf3d3' },
  orange: { ink: '#9a4400', fill: '#fdece0' },
  red: { ink: '#a12a2a', fill: '#fceaea' },
  pink: { ink: '#9b2368', fill: '#fceaf4' },
  purple: { ink: '#6a3aa0', fill: '#f3ecfb' },
  grey: { ink: '#46525e', fill: '#eef1f4' },
} as const
export type CategoryId = keyof typeof CATEGORY_COLOURS
export const CATEGORY_IDS = Object.keys(CATEGORY_COLOURS) as CategoryId[]
export const DEFAULT_CATEGORY_NAMES: Record<CategoryId, string> = {
  teal: 'Ideas', green: 'Actions', amber: 'Questions', orange: 'Budget', red: 'Risks', pink: 'People', purple: 'Decisions', grey: 'Background',
}
/** The look of a bubble with no category. */
export const NO_CATEGORY = { ink: '#1d5fa8', fill: '#f4f9fe' }

/** Colours for selected words. All reach 4.5:1 on every fill above. */
export const TEXT_COLOURS = { blue: '#1a4f8f', green: '#22592a', red: '#98221f', purple: '#5f3391', orange: '#853a00' } as const
export const HIGHLIGHT = '#ffe58a'
