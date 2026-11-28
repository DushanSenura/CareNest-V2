'use client';

import { Button, cn } from '@carenest/ui';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

const OPTIONS = [
  { value: 'light', label: 'Light theme', icon: Sun },
  { value: 'dark', label: 'Dark theme', icon: Moon },
  { value: 'system', label: 'System theme', icon: Monitor },
] as const;

const subscribe = () => () => {};

/** Cross-fades between themes where the browser supports it and motion is welcome. */
function withTransition(change: () => void) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !document.startViewTransition) change();
  else document.startViewTransition(() => flushSync(change));
}

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  // The stored theme is unknown on the server; show no selection until hydrated.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <div
      role="group"
      aria-label="Colour theme"
      className={cn(
        'flex rounded-lg border bg-surface p-1',
        compact && 'rounded-full bg-surface/90 p-0.5 shadow-card backdrop-blur-sm',
      )}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const selected = hydrated && theme === value;
        return (
          <Button
            key={value}
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-pressed={selected}
            title={label}
            disabled={!hydrated}
            className={cn(
              compact && 'size-9 rounded-full pointer-coarse:size-11',
              selected && 'bg-primary/10 text-primary',
            )}
            onClick={() => withTransition(() => setTheme(value))}
          >
            <Icon aria-hidden />
          </Button>
        );
      })}
    </div>
  );
}
