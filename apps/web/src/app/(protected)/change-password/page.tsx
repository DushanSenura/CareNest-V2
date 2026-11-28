'use client';

import { Alert, Card, CardContent, CardHeader } from '@carenest/ui';
import { useRouter } from 'next/navigation';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { useUser } from '@/features/auth/session';

export default function ChangePasswordPage() {
  const { user, href } = useUser();
  const router = useRouter();
  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Change your password</h1>
      </CardHeader>
      <CardContent className="grid gap-4">
        {user.mustChangePassword && (
          <Alert>You are using a temporary password. Replace it to continue.</Alert>
        )}
        <ChangePasswordForm onChanged={() => router.replace(href())} />
      </CardContent>
    </Card>
  );
}
