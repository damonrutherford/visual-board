import type * as Y from 'yjs'
import type { Store } from '../store'

export type SaveState = 'saved' | 'saving' | 'offline' | 'failed'
export type Phase = 'loading' | 'ready' | 'refused'

/** What a link needs from an open board. The link fills the document, saves its changes and reports how that is going. */
export interface Linked { id: string; doc: Y.Doc; phase: Store<Phase>; save: Store<SaveState> }
export interface BoardLink { destroy(): void }
