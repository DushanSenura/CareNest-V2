'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AttendanceList } from '@/features/hr/attendance';

export default function AttendancePage() {
  return (
    <RequireAccess anyOf={['attendance.read', 'attendance.manage']}>
      <AttendanceList />
    </RequireAccess>
  );
}
