import type { KeyInfo, KeyProblem, ServiceId } from './services'

/** only: the one service it is for, left out: any AI. kept: what is known of the key there is, never the key. refused: its service does not take it any more. */
export type KeyBegin = { kept: KeyInfo | null; refused: boolean; only?: ServiceId }
/** All the key's own window can say to main (src/main/key/window.ts). The editor's page has none of it. */
export interface KeyBridge {
  begin(): Promise<KeyBegin>
  /** Tries the key with one tiny question and keeps it. address and model: for a service of the user's own. */
  take(typed: { service: ServiceId; key: string; address: string; model: string }): Promise<'ready' | KeyProblem>
  /** Takes the key that is kept out of KapeCut. */
  drop(): Promise<void>
  /** Opens the page of the service where a key is made. */
  page(service: ServiceId): Promise<void>
  /** How tall the form is. */
  tall(height: number): Promise<void>
  close(): Promise<void>
}
