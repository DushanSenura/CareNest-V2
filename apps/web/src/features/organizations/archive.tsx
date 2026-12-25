'use client';

import { Button } from '@carenest/ui';
import { archiveSchema } from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from './shared';

/** Archives an organization or facility, or restores one already archived. */
export function ArchiveButton({
  kind,
  unit,
}: {
  kind: 'organization' | 'facility';
  unit: { id: string; name: string; version: number; archivedAt: string | null };
}) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  const restoring = !!unit.archivedAt;
  const action = restoring ? 'Restore' : 'Archive';
  const path = `/${kind === 'facility' ? 'facilities' : 'organizations'}/${unit.id}`;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {action} {kind}
      </Button>
      {open && (
        <EntityDialog
          title={`${action} ${unit.name}`}
          description={
            restoring
              ? 'Accounts assigned here can use it again.'
              : 'Nothing is deleted. Access through any role inside it ends at once. It is refused while residents are in care.'
          }
          submitLabel={action}
          schema={archiveSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: unit.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `${path}/${action.toLowerCase()}`,
              body,
              restoring ? 'Restored.' : 'Archived.',
            )
          }
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
