'use client';

import type { RecordDocumentEntry } from '@carenest/types';
import { Button, EmptyState, TextField } from '@carenest/ui';
import { archiveDocumentSchema } from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { Panel } from '@/features/platform/section';
import { PreviewButton } from '@/components/forms/preview';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

/** Files kept with a supplier or an asset. They are archived, never deleted. */
export function RecordDocuments({
  documents,
  uploadPath,
  documentPath,
  manages,
}: {
  documents: RecordDocumentEntry[];
  uploadPath: string;
  /** Where one document is downloaded and archived, without the id. */
  documentPath: string;
  manages: boolean;
}) {
  const save = useSave();
  const [title, setTitle] = useState('');
  const [archiving, setArchiving] = useState<RecordDocumentEntry | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('title', title.trim() || file.name);
      body.append('file', file);
      return save('POST', uploadPath, body, 'Document uploaded.');
    },
    onSuccess: () => setTitle(''),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title="Documents">
      <div className="grid gap-3 text-sm">
        {documents.length === 0 ? (
          <EmptyState title="No documents" />
        ) : (
          <ul aria-label="Documents" className="divide-y">
            {documents.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <a
                    className="inline-flex min-h-11 items-center font-medium break-all text-primary underline"
                    href={`/api/v1${documentPath}/${item.id}/download`}
                    download
                  >
                    {item.title}
                  </a>
                  <p className="text-muted-foreground">
                    {item.uploadedBy} · {formatDateTime(item.at)}
                    {item.archivedReason && ` · archived: ${item.archivedReason}`}
                  </p>
                </div>
                <PreviewButton
                  href={`/api/v1${documentPath}/${item.id}/download`}
                  title={item.title}
                  mimeType={item.mimeType}
                />
                {manages && !item.archivedReason && (
                  <Button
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
        )}
        {manages && (
          <div className="grid gap-3 border-t pt-3 sm:grid-cols-2 print:hidden">
            <TextField
              label="Document title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <label className="grid gap-1 font-medium">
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
        )}
      </div>
      {archiving && (
        <EntityDialog
          title={`Archive: ${archiving.title}`}
          submitLabel="Archive document"
          schema={archiveDocumentSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save('POST', `${documentPath}/${archiving.id}/archive`, body, 'Document archived.')
          }
          onClose={() => setArchiving(null)}
        />
      )}
    </Panel>
  );
}
