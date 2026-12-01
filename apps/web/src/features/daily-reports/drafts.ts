/**
 * What the open forms of a report have not yet saved, so that one button can save them all and a
 * change of resident can ask first. It holds states and callbacks only, never what was typed.
 */
import { createContext } from 'react';

export type SaveState = 'clean' | 'unsaved' | 'saving' | 'saved' | 'failed' | 'offline' | 'locked';

export interface DraftForm {
  state: SaveState;
  /** Saves what is waiting. */
  flush: () => Promise<void>;
  /** Forgets what is waiting. */
  drop: () => void;
  /** True when nothing is waiting to be saved. */
  saved: () => boolean;
}

const AT_RISK: readonly SaveState[] = ['unsaved', 'saving', 'failed', 'offline'];
/** The most pressing state first. */
const ORDER: readonly SaveState[] = ['locked', 'failed', 'offline', 'saving', 'unsaved', 'saved'];

export function createDraftStore() {
  const forms = new Map<string, DraftForm>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  return {
    set(key: string, form: DraftForm) {
      forms.set(key, form);
      changed();
    },
    remove(key: string) {
      forms.delete(key);
      changed();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    status(): SaveState {
      const states = new Set([...forms.values()].map((form) => form.state));
      return ORDER.find((state) => states.has(state)) ?? 'clean';
    },
    atRisk: () => [...forms.values()].some((form) => AT_RISK.includes(form.state)),
    /** Whether everything is saved afterwards. */
    async saveAll() {
      const open = [...forms.values()];
      await Promise.all(open.map((form) => form.flush()));
      return open.every((form) => form.saved());
    },
    dropAll: () => forms.forEach((form) => form.drop()),
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;

export const DraftsContext = createContext<DraftStore | null>(null);
