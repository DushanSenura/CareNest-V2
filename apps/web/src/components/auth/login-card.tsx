import { Alert, cn } from '@carenest/ui';
import { DevelopmentLogin } from '@/features/auth/development-login';
import { LoginForm } from '@/features/auth/login-form';
import { LoginBrand } from './login-brand';
import { ResidenceIllustration } from './residence-illustration';

export function LoginCard({ sessionExpired }: { sessionExpired: boolean }) {
  return (
    <section
      aria-labelledby="sign-in-heading"
      className="relative flex w-full max-w-[35rem] animate-rise flex-col overflow-hidden rounded-[1.75rem] border bg-surface shadow-[0_24px_60px_-24px_rgb(0_91_87/0.35)] split:rounded-[2rem] min-[100rem]:max-w-[40rem]"
      style={{ animationDelay: '80ms' }}
    >
      <div className="grid gap-5 px-5 pt-7 min-[23.4375rem]:px-6 sm:px-10 sm:pt-9 split:px-[clamp(1.75rem,3.6vw,4.25rem)] split:pt-[clamp(1.5rem,5vh,3rem)] compact:gap-3 compact:pt-5">
        <LoginBrand variant="card" />
        <div>
          <h1
            id="sign-in-heading"
            className="text-[2rem] leading-tight font-bold tracking-tight compact:text-2xl"
          >
            Sign in
          </h1>
          <p className="mt-1 text-muted-foreground compact:text-sm">
            Use your CareNest account to continue.
          </p>
        </div>
        {sessionExpired && <Alert>Your session ended. Sign in again to continue.</Alert>}
        <LoginForm />
        {/* Left out of production builds; the API also has no such route there. */}
        {process.env.NODE_ENV === 'development' && <DevelopmentLogin />}
      </div>
      <ResidenceIllustration
        className={cn(
          'mt-4 h-[clamp(5.5rem,17vh,11.5rem)] compact:mt-2 compact:h-[clamp(3.5rem,11vh,6rem)]',
          // The extra section needs the room on a laptop-height screen.
          process.env.NODE_ENV === 'development' && 'compact:mt-0 compact:h-10',
        )}
      />
    </section>
  );
}
