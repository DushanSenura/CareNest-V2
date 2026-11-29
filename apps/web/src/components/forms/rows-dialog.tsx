'use client';

import { Alert, Button, Dialog, DialogContent, SelectField, TextField } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { z } from 'zod';
import { errorMessage } from '@/lib/api';
import type { Option } from './entity-dialog';

export type Values = Record<string, string>;

export interface Column {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'select';
  /** For selects. May depend on the heading fields and on the row. */
  options?: Option[] | ((head: Values, row: Values) => Option[]);
  placeholder?: string;
  hint?: string;
}

function Field({
  column,
  label,
  head,
  row,
  onChange,
}: {
  column: Column;
  label: string;
  head: Values;
  row: Values;
  onChange: (value: string) => void;
}) {
  const value = row[column.name] ?? '';
  if (column.type === 'select') {
    const options =
      typeof column.options === 'function' ? column.options(head, row) : (column.options ?? []);
    return (
      <SelectField
        label={label}
        hint={column.hint}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {column.placeholder !== undefined && <option value="">{column.placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
    );
  }
  return (
    <TextField
      label={label}
      hint={column.hint}
      type={column.type ?? 'text'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** A form with heading fields and any number of lines, checked with the API's own schema. */
export function RowsDialog({
  title,
  description,
  submitLabel,
  fields = [],
  initial = {},
  columns,
  rows: initialRows,
  rowName = 'Line',
  rowLabels,
  newRow,
  schema,
  toBody,
  onSubmit,
  onClose,
}: {
  title: string;
  description?: string;
  submitLabel: string;
  fields?: Column[];
  initial?: Values;
  columns: Column[];
  rows: Values[];
  rowName?: string;
  /** Names fixed lines, in the order given. */
  rowLabels?: string[];
  /** Omitted when lines are fixed and cannot be added or removed. */
  newRow?: Values;
  schema: z.ZodType;
  toBody: (head: Values, rows: Values[]) => unknown;
  onSubmit: (body: unknown) => Promise<unknown>;
  onClose: () => void;
}) {
  const [head, setHead] = useState<Values>(initial);
  const [rows, setRows] = useState(() => initialRows.map((row, key) => ({ key, row })));
  const [problems, setProblems] = useState<string[]>([]);
  const submit = useMutation({ mutationFn: onSubmit, onSuccess: onClose });
  const labelOf = (path: PropertyKey[]) => {
    const [first, index, field] = path;
    if (typeof index === 'number') {
      const column = columns.find((c) => c.name === field);
      const line = rowLabels?.[index] ?? `${rowName} ${index + 1}`;
      return `${line}${column ? `, ${column.label.toLowerCase()}` : ''}`;
    }
    return [...fields, ...columns].find((f) => f.name === first)?.label ?? rowName;
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={title} description={description}>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const body = toBody(
              head,
              rows.map((entry) => entry.row),
            );
            const result = schema.safeParse(body);
            setProblems(
              (result.error?.issues ?? []).map(
                (issue) => `${labelOf(issue.path)}: ${issue.message}`,
              ),
            );
            if (result.success) submit.mutate(body);
          }}
        >
          {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
          {problems.length > 0 && (
            <Alert tone="danger">
              <ul>
                {[...new Set(problems)].map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </Alert>
          )}
          {fields.map((column) => (
            <Field
              key={column.name}
              column={column}
              label={column.label}
              head={head}
              row={head}
              onChange={(value) => setHead({ ...head, [column.name]: value })}
            />
          ))}
          {rows.map(({ key, row }, index) => (
            <fieldset key={key} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
              <legend className="px-1 text-sm font-medium">
                {rowLabels?.[key] ?? `${rowName} ${index + 1}`}
              </legend>
              {columns.map((column) => (
                <Field
                  key={column.name}
                  column={column}
                  label={column.label}
                  head={head}
                  row={row}
                  onChange={(value) =>
                    setRows(
                      rows.map((entry) =>
                        entry.key === key
                          ? { key, row: { ...entry.row, [column.name]: value } }
                          : entry,
                      ),
                    )
                  }
                />
              ))}
              {newRow && rows.length > 1 && (
                <Button
                  variant="secondary"
                  className="justify-self-start sm:col-span-2"
                  aria-label={`Remove ${rowName.toLowerCase()} ${index + 1}`}
                  onClick={() => setRows(rows.filter((entry) => entry.key !== key))}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              )}
            </fieldset>
          ))}
          {newRow && (
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() =>
                setRows([
                  ...rows,
                  { key: Math.max(-1, ...rows.map((entry) => entry.key)) + 1, row: newRow },
                ])
              }
            >
              <Plus aria-hidden />
              Add {rowName.toLowerCase()}
            </Button>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submit.isPending}>
              {submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
