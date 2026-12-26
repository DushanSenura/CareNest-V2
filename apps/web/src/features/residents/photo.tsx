'use client';

import type { ResidentDetail } from '@carenest/types';
import { Button } from '@carenest/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { errorMessage, send } from '@/lib/api';

export function ResidentPhoto({ resident, closed }: { resident: ResidentDetail; closed: boolean }) {
  const { can } = useUser();
  const queryClient = useQueryClient();
  const [changed, setChanged] = useState(0);
  const path = `/residents/${resident.id}/photo`;
  const change = useMutation({
    mutationFn: (file: File | null) => {
      if (!file) return send('POST', `${path}/removal`, {});
      const body = new FormData();
      body.append('file', file);
      return send('POST', path, body);
    },
    onSuccess: async () => {
      toast.success('Photograph saved.');
      setChanged((value) => value + 1);
      await queryClient.invalidateQueries({ queryKey: ['residents', resident.id] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const manages = can('residents.update') && !closed;
  if (!resident.hasPhoto && !manages) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm print:hidden">
      {resident.hasPhoto && (
        // A private file behind the session, which the image optimiser cannot fetch.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/v1${path}?v=${changed}`}
          alt={`Photograph of ${resident.firstName} ${resident.lastName}`}
          className="size-20 rounded-md border object-cover"
        />
      )}
      {manages && (
        <label className="grid min-w-0 grid-cols-1 gap-1 font-medium">
          {resident.hasPhoto ? 'Replace photograph' : 'Add a photograph'} (PNG or JPEG)
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="min-h-11 w-full min-w-0 text-sm font-normal"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) change.mutate(file);
              event.target.value = '';
            }}
          />
        </label>
      )}
      {manages && resident.hasPhoto && (
        <Button variant="secondary" size="sm" onClick={() => change.mutate(null)}>
          Remove photograph
        </Button>
      )}
    </div>
  );
}
