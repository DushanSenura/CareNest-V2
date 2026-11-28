import { APP } from '@carenest/constants';
import { cn } from '@carenest/ui';

/** Heart-and-home mark from the approved sign-in design. Inherits the text colour. */
export function CareNestMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 64 60"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path
        d="M32 55 9.5 33.5C2 26 2.5 14 10.5 8c7-5 16.5-3.5 21.5 4 5-7.500 14.500-9 21.500-4 8 6 8.500 18 1 25.500L32 55Z"
        strokeWidth="5.500"
      />
      <path d="M19 37.500 32 26l13 11.500" strokeWidth="4.500" />
      <path
        d="M27.500 36.500h3.500v3.500h-3.500zM33.500 36.500H37V40h-3.500zM27.500 42.500h3.500V46h-3.500zM33.500 42.500H37V46h-3.500z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** `hero` sits on the teal panel; `card` is centred above the form. */
export function LoginBrand({ variant }: { variant: 'hero' | 'card' }) {
  const hero = variant === 'hero';
  return (
    <div className={cn('flex items-center gap-3', hero ? 'text-white' : 'justify-center')}>
      <CareNestMark
        className={cn(
          'shrink-0',
          hero
            ? 'h-[clamp(2.75rem,min(5vw,8vh),5.5rem)] w-auto short:h-10'
            : 'h-14 w-auto text-primary compact:h-11 short:h-12',
        )}
      />
      <div className="leading-tight">
        <p
          className={cn(
            'font-bold tracking-tight',
            hero ? 'text-[clamp(1.5rem,min(2.8vw,4.8vh),3.25rem)]' : 'text-3xl compact:text-2xl',
          )}
        >
          {hero ? (
            APP.name
          ) : (
            <>
              Care<span className="text-primary">Nest</span>
            </>
          )}
        </p>
        <p
          className={cn(
            hero
              ? 'text-[clamp(0.75rem,min(1.15vw,2vh),1.25rem)] text-white/95'
              : 'text-right text-sm text-muted-foreground',
          )}
        >
          {hero ? 'Senior Residence Management System' : `by ${APP.developer}`}
        </p>
      </div>
    </div>
  );
}
