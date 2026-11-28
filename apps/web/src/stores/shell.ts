import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ShellState {
  collapsed: boolean;
  /** Navigation groups the person opened. The group of the current page is always open. */
  openGroups: string[];
  toggleSidebar: () => void;
  toggleGroup: (label: string) => void;
}

/** Layout preferences only. Nothing about people or records may be persisted here. */
export const useShell = create<ShellState>()(
  persist(
    (set) => ({
      collapsed: false,
      openGroups: [],
      toggleSidebar: () => set((state) => ({ collapsed: !state.collapsed })),
      toggleGroup: (label) =>
        set((state) => ({
          openGroups: state.openGroups.includes(label)
            ? state.openGroups.filter((item) => item !== label)
            : [...state.openGroups, label],
        })),
    }),
    // Restored after hydration so server and first client render agree.
    {
      name: 'carenest.shell',
      version: 2,
      skipHydration: true,
      // Version 1 stored closed groups; only the sidebar width carries over.
      migrate: (stored) => ({
        collapsed: !!(stored as { collapsed?: boolean }).collapsed,
        openGroups: [] as string[],
      }),
    },
  ),
);
