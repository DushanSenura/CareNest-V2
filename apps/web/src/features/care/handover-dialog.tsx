'use client';

import {
  Alert,
  Button,
  CheckboxField,
  Dialog,
  DialogContent,
  SelectField,
  TextareaField,
  TextField,
} from '@carenest/ui';
import { createHandoverSchema, SHIFT_PERIODS } from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useSave } from '@/features/organizations/shared';
import { choices, today, usePlaces } from '@/features/residents/shared';
import { useUser } from '@/features/auth/session';
import { errorMessage } from '@/lib/api';
import { useCareResidents } from './shared';

interface Note {
  key: number;
  residentId: string;
  note: string;
  attention: boolean;
}

export function HandoverDialog({ onClose }: { onClose: () => void }) {
  const { user } = useUser();
  const save = useSave();
  const places = usePlaces();
  const residents = useCareResidents();
  const [chosenFacility, setFacility] = useState('');
  const [shiftDate, setDate] = useState(today);
  const [period, setPeriod] = useState<string>('MORNING');
  const [summary, setSummary] = useState('');
  const [notes, setNotes] = useState<Note[]>([]);
  const [problem, setProblem] = useState('');
  const own = user.context.facility?.id ?? user.assignment.facility?.id;
  const facilityId = chosenFacility || own || places.data?.[0]?.id || '';
  const options = (residents.data ?? []).filter(
    (person) => person.facilityId === facilityId && person.status !== 'PENDING_ADMISSION',
  );
  const change = (key: number, values: Partial<Note>) =>
    setNotes((all) => all.map((item) => (item.key === key ? { ...item, ...values } : item)));

  const create = useMutation({
    mutationFn: (body: unknown) => save('POST', '/care/handovers', body, 'Handover saved.'),
    onSuccess: onClose,
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title="New handover"
        description="Handovers cannot be changed after saving. They send no alarm."
      >
        <form
          method="post"
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = createHandoverSchema.safeParse({
              facilityId,
              branchId: user.context.branch?.id ?? user.assignment.branch?.id ?? null,
              shiftDate,
              period,
              summary,
              items: notes.map(({ residentId, note, attention }) => ({
                residentId,
                note,
                attention,
              })),
            });
            if (!parsed.success) {
              const issue = parsed.error.issues[0]!;
              return setProblem(
                issue.path[0] === 'summary'
                  ? 'Write a summary of the shift.'
                  : 'Each resident note needs a resident and some text.',
              );
            }
            setProblem('');
            create.mutate(parsed.data);
          }}
        >
          {(problem || create.error) && (
            <Alert tone="danger">{problem || errorMessage(create.error)}</Alert>
          )}
          {!own && (places.data?.length ?? 0) > 1 && (
            <SelectField
              label="Facility"
              value={facilityId}
              onChange={(event) => setFacility(event.target.value)}
            >
              {places.data?.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </SelectField>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Shift date"
              type="date"
              value={shiftDate}
              onChange={(event) => setDate(event.target.value)}
            />
            <SelectField
              label="Shift"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              {choices(SHIFT_PERIODS).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
          </div>
          <TextareaField
            label="Summary of the shift"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
          />
          {notes.map((item, index) => (
            <fieldset key={item.key} className="grid gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">Resident note {index + 1}</legend>
              <SelectField
                label="Resident"
                value={item.residentId}
                onChange={(event) => change(item.key, { residentId: event.target.value })}
              >
                <option value="">Choose a resident</option>
                {options.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </SelectField>
              <TextareaField
                label="Note"
                value={item.note}
                onChange={(event) => change(item.key, { note: event.target.value })}
              />
              <CheckboxField
                label="Needs attention next shift"
                checked={item.attention}
                onChange={(event) => change(item.key, { attention: event.target.checked })}
              />
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                aria-label={`Remove resident note ${index + 1}`}
                onClick={() => setNotes((all) => all.filter((n) => n.key !== item.key))}
              >
                Remove
              </Button>
            </fieldset>
          ))}
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-start"
            onClick={() =>
              setNotes((all) => [
                ...all,
                { key: Date.now(), residentId: '', note: '', attention: false },
              ])
            }
          >
            <Plus aria-hidden />
            Add resident note
          </Button>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Save handover
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
