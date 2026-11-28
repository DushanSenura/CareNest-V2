import type { Metadata } from 'next';
import { AuthLayout } from '@/components/layouts/auth-layout';
import { ForgotPasswordForm } from '@/features/auth/recovery-forms';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <AuthLayout title="Forgot password" description="We will email you a link to reset it.">
      <ForgotPasswordForm />
    </AuthLayout>
  );
}
