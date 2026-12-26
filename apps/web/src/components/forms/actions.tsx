'use client';

import { Button } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { useSave } from '@/features/organizations/shared';
import { mirror } from '@/features/schedule/shared';
import { errorMessage } from '@/lib/api';

/** A form validated by the API's own schema, after turning what was typed into its body. */
export const formSchema = <Shape extends z.ZodRawShape>(
  shape: Shape,
  api: z.ZodType,
  toBody: (values: Record<string, unknown>) => unknown = (values) => values,
) =>
  z.object(shape).superRefine((input, context) => {
    mirror(api, toBody(input as Record<string, unknown>), context);
  });

/** "Peanut, egg" as a list. */
export const toList = (value: unknown) =>
  String(value ?? '')
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

/** A button that changes a record at once and says why if it could not. */
export function ActionButton({
  label,
  name,
  path,
  body,
  message,
  method = 'POST',
}: {
  label: string;
  /** Names the record for screen readers when several rows show the same button. */
  name?: string;
  path: string;
  body?: unknown;
  message: string;
  method?: 'POST' | 'PUT' | 'DELETE';
}) {
  const save = useSave();
  const run = useMutation({
    mutationFn: () => save(method, path, body ?? {}, message),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Button
      variant="secondary"
      aria-label={name ? `${label}: ${name}` : undefined}
      loading={run.isPending}
      onClick={() => run.mutate()}
    >
      {label}
    </Button>
  );
}
