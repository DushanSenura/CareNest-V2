'use client';

import { Button, Dialog, DialogContent } from '@carenest/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { errorMessage, send } from '@/lib/api';

/** Offered for drafts and withdrawn applications. Everything else is kept. */
export function DeleteApplication({
  application,
}: {
  application: {
    id: string;
    version: number;
    status: string;
    name: string;
    hasResident: boolean;
  };
}) {
  const { can, href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const draft = application.status === 'DRAFT';
  const remove = useMutation({
    mutationFn: () =>
      send('DELETE', `/admissions/applications/${application.id}?version=${application.version}`),
    onSuccess: async () => {
      toast.success(draft ? 'Draft deleted.' : 'Application deleted.');
      router.replace(href('admissions'));
      await queryClient.invalidateQueries({
        // The deleted record itself must not be asked for again.
        predicate: ({ queryKey }) =>
          ['admissions/applications', 'admissions/enquiries'].includes(String(queryKey[0])) &&
          queryKey[1] !== application.id,
      });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  if ((!draft && application.status !== 'WITHDRAWN') || !can('residents.register')) return null;
  const removed = application.hasResident
    ? `The application for ${application.name}, its assessments and its admission history are removed permanently. The archived resident record and its documents are kept.`
    : `The ${draft ? 'draft' : 'application'} for ${application.name} and its uploaded files are removed permanently.`;
  return (
    <>
      <Button variant="danger" onClick={() => setAsking(true)}>
        <Trash2 aria-hidden />
        {draft ? 'Delete draft' : 'Delete application'}
      </Button>
      {asking && (
        <Dialog open onOpenChange={(open) => !open && setAsking(false)}>
          <DialogContent
            title={draft ? 'Delete this draft?' : 'Delete this application?'}
            description={`${removed} This cannot be undone.`}
          >
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
                Delete permanently
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
