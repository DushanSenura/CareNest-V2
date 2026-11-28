import type { Metadata } from 'next';
import { AuthLayout } from '@/components/layouts/auth-layout';
import { VerifyEmail } from '@/features/auth/recovery-forms';

export const metadata: Metadata = { title: 'Verify email' };

export default function VerifyPage() {
  return (
    <AuthLayout title="Verify your email">
      <VerifyEmail />
    </AuthLayout>
  );
}
