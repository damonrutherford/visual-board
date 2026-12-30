export const SHAPES = ['rounded', 'circle', 'oval', 'rectangle', 'diamond', 'hexagon', 'signpost', 'drawn', 'cloud', 'burst', 'note', 'speech'] as const
export const OUTLINES = ['solid', 'dashed', 'double', 'thick', 'marker-fine', 'marker', 'marker-wide'] as const
/** Pen widths of the outlines that look like a loop drawn with a marker pen. */
export const MARKER_WIDTHS: Partial<Record<(typeof OUTLINES)[number], number>> = { 'marker-fine': 7, marker: 13, 'marker-wide': 21 }
/** Shapes a marker pen follows. The others are circled from outside. */
export const isTraced = (shape: Shape) => shape === 'rounded' || shape === 'drawn' || shape === 'circle' || shape === 'oval'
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

/** What each place in a palette is called. Recolouring keeps the place, so bubbles that matched still match. */
const HUES = ['teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'grey'] as const
const SLOT_OF_CATEGORY: Record<CategoryId, number> = { teal: 0, green: 1, amber: 2, orange: 3, red: 4, pink: 5, purple: 6, grey: 8 }
const SLOT_OF_NONE = 7
type Pair = readonly [line: string, fill: string]
/** Every fill is light enough for black text and every text colour. Every outline stands out from white. */
export const PALETTES = {
  pastel: { name: 'Pastel', hues: HUES, colours: [['#3f938f', '#cdeeea'], ['#5a9155', '#d6f0cf'], ['#a5842a', '#fff3c2'], ['#c0723a', '#ffdfc6'], ['#c9605f', '#ffd6d3'], ['#c2609a', '#fbd7ea'], ['#8d6cc0', '#e5d9f7'], ['#5583bd', '#d3e5fa'], ['#7c8791', '#e6eaee']] },
  fluoro: { name: 'Fluoro', hues: HUES, colours: [['#00968f', '#5ffbee'], ['#0c9a2e', '#86ff7d'], ['#c28400', '#f8ff4a'], ['#d95f00', '#ffbe5c'], ['#ef2b3d', '#ffb0a9'], ['#e6008c', '#ffa8e2'], ['#9a2bff', '#dfb6ff'], ['#0082d6', '#7cdcff'], ['#6d7680', '#e4ecf2']] },
  bold: { name: 'Bold', hues: HUES, colours: [['#00706c', '#8fdcd5'], ['#1b7a2f', '#a5dd9c'], ['#946800', '#ffd84d'], ['#c04a00', '#ffb87a'], ['#c01f2e', '#ffb0a8'], ['#b0186f', '#f9aed6'], ['#6429b0', '#d3baf6'], ['#134fa8', '#a9cdf8'], ['#2f3943', '#cdd5dc']] },
  earthy: { name: 'Earthy', hues: ['sage', 'moss', 'wheat', 'terracotta', 'brick', 'rose', 'plum', 'slate', 'stone'], colours: [['#5f7f6c', '#d5e3d8'], ['#66702c', '#dfe3b8'], ['#97732a', '#f3e2b5'], ['#b05f35', '#f3cdb4'], ['#9c4335', '#eec3b8'], ['#a35f66', '#f0d3d2'], ['#76506e', '#e2d0de'], ['#4f6a78', '#cfdde3'], ['#7d7162', '#e9e2d7']] },
  ocean: { name: 'Ocean', hues: ['lagoon', 'seaweed', 'sand', 'coral', 'starfish', 'shell', 'dusk', 'deep blue', 'mist'], colours: [['#0a8a94', '#b0ebee'], ['#1f8067', '#b5e6d3'], ['#94803f', '#f6ebc9'], ['#cb6245', '#ffd0c0'], ['#b94a55', '#fbc6c5'], ['#ad6a8c', '#f8dbe6'], ['#5a62ae', '#d0d5f7'], ['#14588f', '#b0d6f5'], ['#5f7f8d', '#dfecf1']] },
  greyscale: { name: 'Greyscale', hues: ['white', 'pearl', 'silver', 'cloud', 'ash', 'steel', 'pewter', 'smoke', 'charcoal'], colours: [['#8a8a8a', '#ffffff'], ['#7f7f7f', '#f6f6f6'], ['#747474', '#eeeeee'], ['#686868', '#e6e6e6'], ['#5b5b5b', '#dedede'], ['#4d4d4d', '#d7d7d7'], ['#3d3d3d', '#d0d0d0'], ['#2a2a2a', '#cacaca'], ['#111111', '#c4c4c4']] },
} as const satisfies Record<string, { name: string; hues: readonly string[]; colours: readonly Pair[] }>
export type PaletteId = keyof typeof PALETTES
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[]
/** A bubble's own colour: a palette and a place in it, such as "pastel-3". */
export type ColourId = `${PaletteId}-${number}`
export const coloursIn = (palette: PaletteId) => PALETTES[palette].colours.map((_, i): ColourId => `${palette}-${i}`)
const COLOUR_IDS = new Set<string>(PALETTE_IDS.flatMap(coloursIn))
export const isColour = (value: unknown): value is ColourId => typeof value === 'string' && COLOUR_IDS.has(value)
const split = (colour: ColourId) => { const [palette, slot] = colour.split('-') as [PaletteId, string]; return { palette, slot: Number(slot) } }
export const colourName = (colour: ColourId) => { const { palette, slot } = split(colour); return `${PALETTES[palette].name} ${PALETTES[palette].hues[slot]}` }
/** A background of its own: a palette colour, white, or the category's while the outline has another colour. */
export type FillId = ColourId | 'white' | 'category'
export const isFill = (value: unknown): value is FillId => value === 'white' || value === 'category' || isColour(value)
/** What a bubble is coloured with. `colour` paints the outline, and the background too unless `fill` says otherwise. */
export interface Colours { colour: ColourId | null; fill: FillId | null; category: CategoryId | null }

export const PARTS = ['both', 'outline', 'background'] as const
export type Part = (typeof PARTS)[number]
/** Colours one part of a bubble and leaves the other looking exactly as it did. Null goes back to the category's colour. */
export function recolourPart(look: Colours, part: Part, to: ColourId | 'white' | null): Pick<Colours, 'colour' | 'fill'> {
  const colour = to === 'white' ? look.colour : to
  if (part === 'both') return { colour, fill: null }
  const line = part === 'outline' ? colour : look.colour
  const fill: FillId = part === 'outline' ? look.fill ?? look.colour ?? 'category' : to ?? 'category'
  // Matching parts are kept as one colour, so that they go on following the category together.
  return { colour: line, fill: fill === (line ?? 'category') ? null : fill }
}

const slotFor = (colour: ColourId | null, category: CategoryId | null) => (colour ? split(colour).slot : category ? SLOT_OF_CATEGORY[category] : SLOT_OF_NONE)
/** The matching colours in another palette. White stays white. */
export function inPalette(palette: PaletteId, look: Colours): Pick<Colours, 'colour' | 'fill'> {
  const { fill } = look
  return { colour: `${palette}-${slotFor(look.colour, look.category)}`, fill: fill === null || fill === 'white' ? fill : `${palette}-${slotFor(fill === 'category' ? null : fill, look.category)}` }
}

/** The colours to draw a bubble in. Its own colours come before its category's. The label keeps the category's ink. */
export function paint(look: Colours): { line: string; fill: string; tag: string; /** The background is a palette colour, which may be a strong one. */ tinted: boolean } {
  const base = look.category ? CATEGORY_COLOURS[look.category] : NO_CATEGORY
  const pair = (id: ColourId) => { const { palette, slot } = split(id); return PALETTES[palette].colours[slot]! }
  const back = look.fill ?? look.colour ?? 'category'
  return {
    line: look.colour ? pair(look.colour)[0] : base.ink, tag: base.ink,
    fill: back === 'white' ? '#ffffff' : back === 'category' ? base.fill : pair(back)[1], tinted: back !== 'white' && back !== 'category',
  }
}
/** What counts as the same colour when colours are kept together: the background, or the outline of a white bubble. */
export function groupColour(look: Colours): string | null {
  const category = look.category && `category ${look.category}`
  const back = look.fill ?? look.colour ?? 'category'
  return back === 'category' ? category : back === 'white' ? look.colour ?? category : back
}

/** Colours for selected words. All reach 4.5:1 on every fill above. */
export const TEXT_COLOURS = { blue: '#1a4f8f', green: '#22592a', red: '#98221f', purple: '#5f3391', orange: '#853a00' } as const
export const HIGHLIGHT = '#ffe58a'
