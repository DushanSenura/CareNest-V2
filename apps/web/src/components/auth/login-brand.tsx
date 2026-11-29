import { APP } from '@carenest/constants';
import { cn } from '@carenest/ui';
import Image from 'next/image';
import mark from '@/assets/logo-mark.png';

/**
 * The emblem of the supplied logo (see `infrastructure/scripts/brand-icons.mjs`). It sits on a
 * white tile, because its teal would disappear into the dark sidebar and panels.
 */
export function CareNestMark({ className }: { className?: string }) {
  return (
    <Image
      src={mark}
      alt=""
      aria-hidden
      priority
      sizes="128px"
      className={cn('aspect-square rounded-[22%] bg-white p-[3%]', className)}
    />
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
            ? 'h-[clamp(3.25rem,min(6vw,9.5vh),6.5rem)] w-auto short:h-12'
            : 'h-20 w-auto compact:h-16 short:h-14',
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
