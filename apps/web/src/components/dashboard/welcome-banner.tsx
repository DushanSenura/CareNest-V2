import { MapPin } from 'lucide-react';
import { ResidenceIllustration } from '@/components/auth/residence-illustration';

/** The artwork has its own column, so it can never run over the text. */
export function WelcomeBanner({
  name,
  description,
  context,
}: {
  name: string;
  description: string;
  context: string;
}) {
  return (
    <section className="@container relative overflow-hidden rounded-2xl border bg-linear-to-br from-brand-mint via-brand-mint to-surface shadow-card">
      <svg
        aria-hidden
        focusable="false"
        viewBox="0 0 800 160"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full text-accent/10"
      >
        <path d="M800 0H420c-60 50-20 110-110 160h490Z" fill="currentColor" />
        <path d="M800 40c-90 70-210 20-300 120h300Z" fill="currentColor" />
      </svg>
      <div className="relative flex items-stretch gap-4">
        <div className="min-w-0 flex-1 px-5 py-4 sm:px-6 sm:py-5">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Welcome back, {name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/25 bg-surface/80 px-3 py-1 text-xs font-medium">
            <MapPin aria-hidden className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">{context}</span>
          </p>
        </div>
        <div className="hidden w-[22rem] shrink-0 items-end overflow-hidden pr-4 @xl:flex @3xl:w-[26rem]">
          <ResidenceIllustration className="h-28 w-full" />
        </div>
      </div>
    </section>
  );
}
