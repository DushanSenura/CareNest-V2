'use client';

import type { EquipmentEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { assignEquipmentSchema, returnEquipmentSchema } from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { type ResidentRef, ResidentLink, useResidentField } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { FilterSelect, formatDay, today } from '@/features/residents/shared';

function AssignDialog({ residentId, onClose }: { residentId?: string; onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField(residentId, true);
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="Assign assistive equipment"
      submitLabel="Assign equipment"
      schema={assignEquipmentSchema}
      fields={[
        ...resident.field,
        { name: 'item', label: 'Equipment' },
        { name: 'identifier', label: 'Label or serial number' },
        { name: 'assignedOn', label: 'Assigned on', type: 'date' },
        { name: 'instructions', label: 'Instructions for use', type: 'textarea' },
      ]}
      defaults={{
        ...resident.defaults,
        item: '',
        identifier: '',
        assignedOn: today(),
        instructions: '',
      }}
      onSubmit={(body) => save('POST', '/rehab/equipment', body, 'Equipment assigned.')}
      onClose={onClose}
    />
  );
}

export function EquipmentList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can } = useUser();
  const save = useSave();
  const [returned, setReturned] = useState('');
  const [dialog, setDialog] = useState<
    { kind: 'assign' } | { kind: 'return'; entry: EquipmentEntry } | null
  >(null);
  const close = () => setDialog(null);
  return (
    <>
      <ResourceList<EquipmentEntry>
        title="Assistive equipment"
        headingLevel={headingLevel}
        path="rehab/equipment"
        searchLabel="Search equipment"
        filters={{ returned, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="Possession"
            value={returned}
            onChange={setReturned}
            all="All records"
            options={[
              { value: 'false', label: 'In use' },
              { value: 'true', label: 'Returned' },
            ]}
          />
        }
        create={
          can('rehabilitation.manage') && resident?.open !== false
            ? { label: 'Assign equipment', onClick: () => setDialog({ kind: 'assign' }) }
            : undefined
        }
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-medium">{item.item}</span>
                {item.identifier && ` · ${item.identifier}`}
                {!resident && (
                  <>
                    {' '}
                    · <ResidentLink resident={item.resident} />
                  </>
                )}
              </p>
              {item.returned ? <Badge>Returned</Badge> : <Badge tone="success">In use</Badge>}
            </div>
            <p className="text-muted-foreground">
              Assigned {formatDay(item.assignedOn)} by {item.assignedBy}
            </p>
            {item.instructions && <p>{item.instructions}</p>}
            {item.returned && (
              <p>
                Returned {formatDay(item.returned.on)} · {item.returned.by} · {item.returned.note}
              </p>
            )}
            {can('rehabilitation.manage') && !item.returned && (
              <Button
                size="sm"
                className="justify-self-start"
                aria-label={`Record return: ${item.item}, ${item.resident.name}`}
                onClick={() => setDialog({ kind: 'return', entry: item })}
              >
                Record return
              </Button>
            )}
          </article>
        )}
      />
      {dialog?.kind === 'assign' && <AssignDialog residentId={resident?.id} onClose={close} />}
      {dialog?.kind === 'return' && (
        <EntityDialog
          title={`Return: ${dialog.entry.item}`}
          submitLabel="Save return"
          schema={returnEquipmentSchema}
          fields={[
            { name: 'returnedOn', label: 'Returned on', type: 'date' },
            { name: 'note', label: 'Condition and notes', type: 'textarea' },
          ]}
          defaults={{ returnedOn: today(), note: '', version: dialog.entry.version }}
          onSubmit={(body) =>
            save('POST', `/rehab/equipment/${dialog.entry.id}/return`, body, 'Return saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
