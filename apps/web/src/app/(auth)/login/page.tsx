import type { Metadata } from 'next';
import { LoginCard } from '@/components/auth/login-card';
import { LoginLayout } from '@/components/auth/login-layout';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <LoginLayout>
      <LoginCard sessionExpired={reason === 'expired'} />
    </LoginLayout>
  );
}
