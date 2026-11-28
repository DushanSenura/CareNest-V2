import type { ReactNode } from 'react';
import { ThemeSwitcher } from '@/components/navigation/theme-switcher';
import { LoginHero } from './login-hero';

/** Soft shapes behind the card. */
function PanelShapes() {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 800 900"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 hidden h-full w-full text-brand-soft split:block"
    >
      <path
        d="M800 0v210C700 190 640 120 560 70 500 30 430 8 380 0Z"
        fill="currentColor"
        opacity="0.22"
      />
      <path
        d="M800 640c-70 40-90 130-190 175-70 32-130 52-180 85h370Z"
        fill="currentColor"
        opacity="0.3"
      />
      <path d="M800 740c-80 30-130 100-230 160h230Z" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

/** The curved seam that lets the form panel flow over the photograph. */
function PanelEdge() {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 100 900"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-y-0 right-[calc(100%-2px)] z-10 hidden h-full w-[clamp(2rem,6vw,7.5rem)] split:block"
    >
      <path
        d="M100 0H52C14 100 0 210 20 330c28 160 72 240 62 390-6 80-36 130-56 180h74Z"
        className="fill-brand-soft/55"
      />
      <path
        d="M100 0H78C40 110 26 220 44 330c26 160 62 240 52 380-4 80-24 140-38 190h42Z"
        className="fill-background"
      />
    </svg>
  );
}

/**
 * Two columns on wide screens; on narrow or portrait screens the card overlaps the foot of the
 * hero and the page scrolls normally.
 */
export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-x-clip bg-background text-foreground split:grid split:grid-cols-[minmax(0,51fr)_minmax(0,49fr)]">
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20">
        <ThemeSwitcher compact />
      </div>
      <LoginHero />
      <div className="relative flex min-w-0 flex-col items-center bg-linear-to-b from-brand-deep from-0% to-brand-mint to-[6rem] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 split:justify-center split:bg-background split:bg-none split:px-8 split:pt-16 split:pb-8 compact:pt-14 compact:pb-3">
        <PanelShapes />
        <PanelEdge />
        <div className="relative z-10 -mt-8 flex w-full justify-center split:mt-0">{children}</div>
      </div>
    </main>
  );
}
