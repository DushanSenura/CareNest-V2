import { cn } from '@carenest/ui';

/** Decorative residence scene drawn with theme colours. */
export function ResidenceIllustration({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 640 180"
      preserveAspectRatio="xMidYMax meet"
      // The landscape runs past the view box to fill any card width; the card clips it.
      overflow="visible"
      className={cn('block w-full text-brand-soft', className)}
    >
      {/* Landscape */}
      <path
        d="M-640 120C-480 70-320 150-150 112-90 88-40 100 0 128c40-38 92-44 134-18 38-30 96-24 124 8 60-20 150-26 220-4 34-34 100-36 162-6 130-50 330 20 640 0v72H-640Z"
        fill="currentColor"
        opacity="0.28"
      />
      <path
        d="M-640 150c220-30 420 20 640 4 96-24 196-20 300-8 128 14 236-18 340-2 200 22 420-24 640 0v36H-640Z"
        fill="currentColor"
        opacity="0.38"
      />

      {/* Trees */}
      <g fill="currentColor" opacity="0.75">
        <ellipse cx="148" cy="82" rx="30" ry="34" />
        <ellipse cx="520" cy="66" rx="40" ry="46" />
      </g>
      <g stroke="currentColor" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M148 92v58M148 112l-13-13M148 104l12-12" />
        <path d="M520 78v72M520 108l-18-18M520 98l17-17" />
      </g>

      {/* Residence */}
      <g fill="currentColor">
        <path d="M230 98h70v-8h-76Z" />
        <path d="m270 92 62-38 62 38Z" />
        <path d="M388 90h42l8 10h-44Z" />
        <rect x="318" y="52" width="10" height="16" />
      </g>
      <g className="fill-surface" stroke="currentColor" strokeWidth="2">
        <rect x="234" y="98" width="62" height="50" />
        <rect x="392" y="100" width="40" height="48" />
        <path d="M280 150V90l52-32 52 32v60Z" />
      </g>
      <g fill="currentColor">
        <path d="M332 87c-9-6-13-11-9-16 3-3 7-2 9 1 2-3 6-4 9-1 4 5 0 10-9 16Z" />
        <path d="M319 150v-34a13 13 0 0 1 26 0v34Z" />
        <path d="M243 110h14v18h-14ZM269 110h14v18h-14ZM292 106h14v20h-14ZM358 106h14v20h-14ZM404 112h14v18h-14Z" />
      </g>

      {/* Bushes and pathway */}
      <g fill="currentColor" opacity="0.7">
        <path d="M184 152a16 16 0 0 1 26-14 18 18 0 0 1 30 14ZM434 152a15 15 0 0 1 25-12 17 17 0 0 1 29 12ZM84 156a13 13 0 0 1 22-10 14 14 0 0 1 24 10Z" />
      </g>
      <path
        d="M322 150c-4 12 40 14 44 22 2 4-12 6-26 8h52c14-10-2-16-22-20-16-4-26-6-22-10Z"
        className="fill-surface"
      />
    </svg>
  );
}
