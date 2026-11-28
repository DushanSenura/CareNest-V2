'use client';

import { Alert, Button, Dialog, DialogContent } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';

/** Asks before an action that cannot simply be undone. */
export function ConfirmDialog({
  title,
  description,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  action: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const run = useMutation({ mutationFn: onConfirm, onSuccess: onClose });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={title} description={description}>
        <div className="grid gap-4">
          {run.error && <Alert tone="danger">{errorMessage(run.error)}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={run.isPending} onClick={() => run.mutate()}>
              {action}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
