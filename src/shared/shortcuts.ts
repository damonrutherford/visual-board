export const ACTIONS = {
  newBubble: { label: 'New bubble', keys: 'n' },
  quickCapture: { label: 'Quick capture', keys: 'c' },
  styles: { label: 'Style and category', keys: 's' },
  link: { label: 'Link the selected bubble to another', keys: 'l' },
  fit: { label: 'Fit everything on screen', keys: 'f' },
  zoomIn: { label: 'Zoom in', keys: '=' },
  zoomOut: { label: 'Zoom out', keys: '-' },
  zoomReset: { label: 'Zoom to 100%', keys: '0' },
  help: { label: 'Shortcut guide', keys: '?' },
} as const
export type Action = keyof typeof ACTIONS
export type Shortcuts = Record<Action, string>
export const ACTION_IDS = Object.keys(ACTIONS) as Action[]
export const DEFAULT_SHORTCUTS = Object.fromEntries(ACTION_IDS.map(a => [a, ACTIONS[a].keys])) as Shortcuts

/** Actions that shortcuts saved before 30 December 2026 know nothing about. */
const ADDED_LATER = new Set<Action>(['link'])

/** Keys the canvas itself uses. */
const FIXED = new Set(['enter', 'escape', 'tab', ' ', 'delete', 'backspace', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'])
export const isUsableKey = (key: string) => /^((alt|shift)\+)*\S{1,12}$/.test(key) && !FIXED.has(key.split('+').at(-1) || '+')

/** The name of a key press, such as "n" or "alt+n". Null for presses that belong to the browser or system. */
export function keyName(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): string | null {
  if (e.ctrlKey || e.metaKey || ['Shift', 'Alt', 'Control', 'Meta', 'Dead', 'Process', 'Unidentified'].includes(e.key)) return null
  return (e.altKey ? 'alt+' : '') + e.key.toLowerCase()
}
/** Fills in defaults and drops anything unknown, unusable or used twice. */
export function cleanShortcuts(raw: unknown): Shortcuts {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  // An action added since these were saved must not take a key the person already uses, or they would lose all their choices.
  const used = new Set(Object.values(source))
  const wanted = ACTION_IDS.map(a => { const k = source[a]; const own = ACTIONS[a].keys; return [a, typeof k === 'string' && isUsableKey(k) ? k : ADDED_LATER.has(a) && !(a in source) && used.has(own) ? `alt+${own}` : own] as const })
  return new Set(wanted.map(w => w[1])).size === wanted.length ? (Object.fromEntries(wanted) as Shortcuts) : { ...DEFAULT_SHORTCUTS }
}
