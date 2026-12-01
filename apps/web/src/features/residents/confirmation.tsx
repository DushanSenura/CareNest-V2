import type { Confirmation } from '@carenest/types';
import { roleLabel } from '@/features/navigation/config';
import { Panel } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';

export function ConfirmationPanel({ confirmation }: { confirmation: Confirmation }) {
  return (
    <Panel title="Admission confirmed">
      <Facts
        items={[
          ['Admission date', formatDay(confirmation.admittedOn)],
          ['Confirmed by', confirmation.by],
          ['Role', confirmation.role && roleLabel(confirmation.role)],
          ['Confirmed at', formatDateTime(confirmation.at)],
        ]}
      />
    </Panel>
  );
}
