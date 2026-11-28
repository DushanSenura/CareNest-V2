import type { ReactNode } from 'react';
import { ProtectedFrame } from '@/components/layouts/protected-frame';

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return <ProtectedFrame>{children}</ProtectedFrame>;
}
