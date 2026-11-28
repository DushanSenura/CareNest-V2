import { LoginBackground } from './login-background';
import { LoginBrand } from './login-brand';
import { LoginFeatures } from './login-features';

/** Organic edge between the photograph and the teal panel: high on the left, falling right. */
function HeroWave() {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 800 200"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-[calc(100%-2px)] h-[clamp(4.5rem,17vh,12rem)] w-full short:h-16"
    >
      <path
        d="M0 22C70-8 165 2 270 62c120 70 190 78 320 92 85 10 150 24 210 46H0Z"
        className="fill-brand-soft/60"
      />
      <path
        d="M0 52C75 18 170 28 265 84c110 66 205 80 335 96 80 10 145 14 200 20H0Z"
        className="fill-brand-solid/80"
      />
      <path
        d="M0 84C80 52 165 62 255 108c105 54 215 66 345 76 80 6 145 10 200 16H0Z"
        className="fill-brand-deep"
      />
    </svg>
  );
}

export function LoginHero() {
  return (
    <section
      aria-label="About CareNest"
      className="relative flex min-w-0 flex-col bg-brand-deep split:min-h-dvh"
    >
      {/* Takes the height the text does not need, so faces are never covered by it. */}
      <div className="relative h-[clamp(13rem,34svh,30rem)] overflow-hidden bg-brand-mint split:h-auto split:min-h-[18rem] split:flex-1 short:h-[clamp(11rem,30svh,15rem)]">
        <LoginBackground />
      </div>
      <div className="relative -mt-px bg-brand-deep text-white">
        <HeroWave />
        <div className="relative mx-auto grid max-w-2xl gap-3 px-5 pb-14 sm:px-8 split:mx-0 split:max-w-none split:gap-[clamp(0.5rem,1.8vh,1.25rem)] split:px-[clamp(1.5rem,5.5vw,7rem)] split:pb-[clamp(1.25rem,5vh,5rem)] short:gap-2 short:pb-12">
          <div className="-mt-6 animate-rise split:-mt-[clamp(0rem,3vh,2.5rem)] short:-mt-4">
            <LoginBrand variant="hero" />
          </div>
          <span aria-hidden className="hidden h-0.5 w-11 bg-white/90 split:block compact:hidden" />
          <p
            className="animate-rise text-[clamp(1.5rem,7vw,2.25rem)] leading-[1.15] font-bold tracking-tight split:text-[clamp(1.75rem,min(2.9vw,4.9vh),4rem)]"
            style={{ animationDelay: '120ms' }}
          >
            Compassionate care,
            <br />
            smarter management.
          </p>
          <p
            className="max-w-[34em] animate-rise text-sm leading-relaxed text-white/90 split:text-[clamp(0.875rem,min(1.2vw,2.1vh),1.375rem)] short:hidden"
            style={{ animationDelay: '180ms' }}
          >
            A modern platform to manage residents, care, staff, operations and everyday care with
            confidence.
          </p>
          <div className="mt-1 split:mt-2 split:max-w-[clamp(34rem,34vw,52rem)]">
            <LoginFeatures />
          </div>
        </div>
      </div>
    </section>
  );
}
