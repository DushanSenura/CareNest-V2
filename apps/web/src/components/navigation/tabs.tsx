'use client';

import { cn } from '@carenest/ui';
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';

export interface Tab {
  key: string;
  label: string;
  content: ReactNode;
}

/** Tabs with arrow-key movement. Only the selected panel is rendered. */
export function Tabs({
  label,
  tabs,
  selected: controlled,
  onSelect,
}: {
  label: string;
  tabs: Tab[];
  /** Given with `onSelect` when the page decides which tab is open. */
  selected?: string;
  onSelect?: (key: string) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(tabs[0]?.key);
  const chosen = controlled ?? own;
  const setChosen = onSelect ?? setOwn;
  const current = tabs.find((tab) => tab.key === chosen) ?? tabs[0];
  if (!current) return null;

  const move = (event: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.key === current.key);
    const target = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setChosen(tabs[target]!.key);
    list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[target]?.focus();
  };

  return (
    <div className="grid min-w-0 gap-4">
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        onKeyDown={move}
        className="flex flex-wrap gap-1 rounded-xl border bg-surface p-1 print:hidden"
      >
        {tabs.map((tab) => {
          const selected = tab.key === current.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`${id}-${tab.key}`}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setChosen(tab.key)}
              className={cn(
                'min-h-10 rounded-lg px-3 text-sm font-medium pointer-coarse:min-h-11',
                selected
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-primary/5',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${current.key}`}>
        {current.content}
      </div>
    </div>
  );
}
