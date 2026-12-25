'use client';

import type {
  EmployeeDocumentEntry,
  LeaveBalanceEntry,
  PerformanceReviewEntry,
  SalaryEntry,
} from '@carenest/types';
import { Button, EmptyState, SelectField, TextField } from '@carenest/ui';
import {
  archiveEmployeeDocumentSchema,
  createPerformanceReviewSchema,
  EMPLOYEE_DOCUMENT_CATEGORIES,
  leaveBalanceSchema,
  PAY_TYPES,
  salarySchema,
  updatePerformanceReviewSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { leaveChoices, useLeaveTypes } from '@/features/hr/leave-types';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices, formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { dayCount } from './shared';

const add = (label: string, onClick: () => void) => (
  <Button size="sm" onClick={onClick}>
    <Plus aria-hidden />
    {label}
  </Button>
);

export function DocumentsSection({ employeeId }: { employeeId: string }) {
  const save = useSave();
  const [category, setCategory] = useState('CONTRACT');
  const [title, setTitle] = useState('');
  const [archiving, setArchiving] = useState<EmployeeDocumentEntry | null>(null);
  const documents = useQuery({
    queryKey: ['hr', 'documents', employeeId],
    queryFn: ({ signal }) =>
      getData<EmployeeDocumentEntry[]>(`/hr/employees/${employeeId}/documents`, signal),
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('category', category);
      body.append('title', title.trim() || file.name);
      body.append('file', file);
      return save('POST', `/hr/employees/${employeeId}/documents`, body, 'Document uploaded.');
    },
    onSuccess: () => setTitle(''),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title="Employment documents">
      <div className="grid gap-3 text-sm">
        <Loaded query={documents}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState title="No documents" />
            ) : (
              <ul aria-label="Employment documents" className="divide-y">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <a
                        className="inline-flex min-h-11 items-center font-medium break-all text-primary underline"
                        href={`/api/v1/hr/documents/${item.id}/download`}
                        download
                      >
                        {item.title}
                      </a>
                      <p className="text-muted-foreground">
                        {humanise(item.category)} · {item.uploadedBy}
                        {item.archivedReason && ` · archived: ${item.archivedReason}`}
                      </p>
                    </div>
                    {!item.archivedReason && (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Archive: ${item.title}`}
                        onClick={() => setArchiving(item)}
                      >
                        Archive
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
        <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
          <SelectField
            label="Document type"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {EMPLOYEE_DOCUMENT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {humanise(value)}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Document title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <label className="grid gap-1 font-medium sm:col-span-2">
            Upload a PDF or image (up to 8 MB)
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="min-h-11 font-normal"
              disabled={upload.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) upload.mutate(file);
                event.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
      {archiving && (
        <EntityDialog
          title={`Archive: ${archiving.title}`}
          submitLabel="Archive document"
          schema={archiveEmployeeDocumentSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save('POST', `/hr/documents/${archiving.id}/archive`, body, 'Document archived.')
          }
          onClose={() => setArchiving(null)}
        />
      )}
    </Panel>
  );
}

export function ReviewsSection({ employeeId }: { employeeId: string }) {
  const save = useSave();
  const [dialog, setDialog] = useState<
    'new' | { kind: 'edit' | 'share'; review: PerformanceReviewEntry } | null
  >(null);
  const close = () => setDialog(null);
  const reviews = useQuery({
    queryKey: ['hr', 'reviews', employeeId],
    queryFn: ({ signal }) =>
      getData<PerformanceReviewEntry[]>(`/hr/employees/${employeeId}/reviews`, signal),
  });
  const editing = dialog && dialog !== 'new' && dialog.kind === 'edit' ? dialog.review : null;
  const fields = [
    { name: 'periodFrom', label: 'Period from', type: 'date' as const },
    { name: 'periodTo', label: 'Period to', type: 'date' as const },
    {
      name: 'rating',
      label: 'Rating, 1 (low) to 5 (high)',
      type: 'select' as const,
      options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) })),
    },
    { name: 'strengths', label: 'Strengths', type: 'textarea' as const },
    { name: 'goals', label: 'Goals', type: 'textarea' as const },
  ];
  return (
    <Panel title="Performance reviews" action={add('New review', () => setDialog('new'))}>
      <Loaded query={reviews}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No reviews" />
          ) : (
            <ul aria-label="Performance reviews" className="divide-y text-sm">
              {items.map((review) => (
                <li key={review.id} className="grid gap-1 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {formatDay(review.periodFrom)} to {formatDay(review.periodTo)} · rating{' '}
                      {review.rating}
                    </p>
                    <State
                      value={review.status === 'DRAFT' ? 'DRAFT' : 'OK'}
                      label={humanise(review.status)}
                    />
                  </div>
                  <p className="whitespace-pre-line">Strengths: {review.strengths}</p>
                  <p className="whitespace-pre-line">Goals: {review.goals}</p>
                  <p className="text-muted-foreground">
                    {review.reviewer}
                    {review.employeeComment && ` · employee: ${review.employeeComment}`}
                  </p>
                  {review.status === 'DRAFT' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDialog({ kind: 'edit', review })}
                      >
                        Edit draft
                      </Button>
                      <Button size="sm" onClick={() => setDialog({ kind: 'share', review })}>
                        Share with employee
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {(dialog === 'new' || editing) && (
        <EntityDialog
          title={editing ? 'Edit review' : 'New review'}
          description="A draft is not shown to the employee until shared."
          submitLabel="Save draft"
          schema={editing ? updatePerformanceReviewSchema : createPerformanceReviewSchema}
          fields={fields}
          defaults={{
            periodFrom: editing?.periodFrom ?? '',
            periodTo: editing?.periodTo ?? today(),
            rating: String(editing?.rating ?? 3),
            strengths: editing?.strengths ?? '',
            goals: editing?.goals ?? '',
            ...(editing ? { version: editing.version } : {}),
          }}
          onSubmit={(body) =>
            editing
              ? save('PUT', `/hr/reviews/${editing.id}`, body, 'Draft saved.')
              : save('POST', `/hr/employees/${employeeId}/reviews`, body, 'Draft saved.')
          }
          onClose={close}
        />
      )}
      {dialog && dialog !== 'new' && dialog.kind === 'share' && (
        <ConfirmDialog
          title="Share this review?"
          description="The employee will see it, and it can no longer be changed."
          action="Share"
          onConfirm={() =>
            save(
              'POST',
              `/hr/reviews/${dialog.review.id}/sharing`,
              { version: dialog.review.version },
              'Review shared.',
            )
          }
          onClose={close}
        />
      )}
    </Panel>
  );
}

export function BalancesSection({ employeeId }: { employeeId: string }) {
  const save = useSave();
  const [setting, setSetting] = useState(false);
  const [year] = useState(() => new Date().getFullYear());
  const types = useLeaveTypes();
  const balances = useQuery({
    queryKey: ['hr', 'balances', employeeId],
    queryFn: ({ signal }) =>
      getData<LeaveBalanceEntry[]>(`/hr/employees/${employeeId}/leave-balances`, signal),
  });
  return (
    <Panel title={`Leave balances ${year}`} action={add('Set entitlement', () => setSetting(true))}>
      <Loaded query={balances}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="No entitlements recorded"
              description="CareNest assumes no statutory figures."
            />
          ) : (
            <ul aria-label="Leave balances" className="divide-y text-sm">
              {items.map((item) => (
                <li key={item.type} className="py-1.5">
                  <span className="font-medium">{humanise(item.type)}</span>: entitled{' '}
                  {item.entitled ?? 'not set'}, approved {dayCount(item.approved)}, waiting{' '}
                  {dayCount(item.pending)}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {setting && (
        <EntityDialog
          title="Set leave entitlement"
          submitLabel="Save entitlement"
          schema={leaveBalanceSchema}
          fields={[
            { name: 'year', label: 'Year', type: 'number' },
            {
              name: 'type',
              label: 'Type of leave',
              type: 'select',
              options: leaveChoices(types.data),
            },
            { name: 'entitledDays', label: 'Days entitled', type: 'number' },
          ]}
          defaults={{ year, type: 'ANNUAL', entitledDays: 0 }}
          onSubmit={(body) =>
            save('PUT', `/hr/employees/${employeeId}/leave-balances`, body, 'Entitlement saved.')
          }
          onClose={() => setSetting(false)}
        />
      )}
    </Panel>
  );
}

/** Pay lines are typed one per line, such as "Meal allowance = 5000". */
const parseLines = (value: string, kind: 'ALLOWANCE' | 'DEDUCTION') =>
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.lastIndexOf('=');
      return { kind, label: line.slice(0, at).trim(), amount: line.slice(at + 1).trim() };
    });

const salaryForm = z
  .object({
    effectiveFrom: z.string(),
    payType: z.string(),
    currency: z.string(),
    basicAmount: z.string(),
    overtimeRate: z.string(),
    allowances: z.string(),
    deductions: z.string(),
    note: z.string(),
  })
  .transform(({ allowances, deductions, ...values }) => ({
    ...values,
    components: [...parseLines(allowances, 'ALLOWANCE'), ...parseLines(deductions, 'DEDUCTION')],
  }))
  .superRefine((values, context) => {
    for (const issue of salarySchema.safeParse(values).error?.issues ?? []) {
      const path = String(issue.path[0]);
      context.addIssue({
        code: 'custom',
        path: [path === 'components' ? 'allowances' : path],
        message: path === 'components' ? 'Write each line as "Name = amount"' : issue.message,
      });
    }
  });

export function PaySection({ employeeId }: { employeeId: string }) {
  const { can } = useUser();
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const salaries = useQuery({
    queryKey: ['payroll', 'salaries', employeeId],
    queryFn: ({ signal }) => getData<SalaryEntry[]>(`/payroll/salaries/${employeeId}`, signal),
  });
  return (
    <Panel
      title="Pay details"
      action={can('payroll.prepare') && add('Add pay details', () => setAdding(true))}
    >
      <Loaded query={salaries}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No pay details" />
          ) : (
            <ul aria-label="Pay details" className="divide-y text-sm">
              {items.map((item) => (
                <li key={item.id} className="py-2">
                  <p className="font-medium">
                    From {formatDay(item.effectiveFrom)}: {item.currency} {item.basicAmount}{' '}
                    {item.payType === 'HOURLY' ? 'an hour' : 'a month'}
                  </p>
                  <p className="text-muted-foreground">
                    Overtime {item.overtimeRate} an hour
                    {item.components.map((c) => ` · ${c.label} ${c.amount}`)} · {item.recordedBy}
                  </p>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {adding && (
        <EntityDialog
          title="Add pay details"
          description="Applies from its start date. Earlier details stay as they were."
          submitLabel="Save pay details"
          schema={salaryForm}
          fields={[
            { name: 'effectiveFrom', label: 'Effective from', type: 'date' },
            { name: 'payType', label: 'Paid', type: 'select', options: choices(PAY_TYPES) },
            { name: 'currency', label: 'Currency code', hint: 'Such as LKR' },
            { name: 'basicAmount', label: 'Monthly salary or hourly wage' },
            { name: 'overtimeRate', label: 'Overtime amount per hour' },
            {
              name: 'allowances',
              label: 'Allowances',
              type: 'textarea',
              hint: 'One per line: Name = amount',
            },
            {
              name: 'deductions',
              label: 'Recurring deductions',
              type: 'textarea',
              hint: 'One per line: Name = amount',
            },
            { name: 'note', label: 'Note' },
          ]}
          defaults={{
            effectiveFrom: today(),
            payType: 'MONTHLY',
            currency: 'LKR',
            basicAmount: '',
            overtimeRate: '0',
            allowances: '',
            deductions: '',
            note: '',
          }}
          onSubmit={(body) =>
            save('POST', `/payroll/salaries/${employeeId}`, body, 'Pay details saved.')
          }
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}
