import { cn } from '@carenest/ui';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';

const TINTS = ['text-tone-teal', 'text-tone-blue', 'text-tone-purple'];

export interface Tile {
  label: string;
  href: string;
  icon: LucideIcon;
}

export function QuickActionGrid({ actions }: { actions: Tile[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] gap-2">
      {actions.map((action, index) => (
        <li key={action.label}>
          <Link
            href={action.href}
            className="relative flex h-full min-h-24 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border p-2 text-center text-xs leading-snug font-medium transition duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-card active:translate-y-0 active:scale-[0.97]"
          >
            <span
              className={cn(
                'relative flex size-9 items-center justify-center rounded-lg',
                TINTS[index % TINTS.length],
              )}
            >
              <span aria-hidden className="absolute inset-0 rounded-lg bg-current opacity-12" />
              <action.icon aria-hidden className="relative size-[1.125rem]" />
            </span>
            {action.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
