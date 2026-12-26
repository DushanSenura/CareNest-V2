'use client';

import type { DocumentCategory, DocumentSummary } from '@carenest/types';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  SelectField,
  TextField,
} from '@carenest/ui';
import { archiveDocumentSchema, DOCUMENT_CATEGORIES } from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel } from '@/features/platform/section';
import { PreviewButton } from '@/components/forms/preview';
import { api, errorMessage, getData, send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const MAX_BYTES = 8 * 1024 * 1024;
const size = (bytes: number) =>
  bytes < 1_048_576
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1_048_576).toFixed(1)} MB`;

/** Mirrors the server's rule so that only permitted choices are offered. The server decides. */
export function useCategories(path: string): DocumentCategory[] {
  const { can } = useUser();
  // Registrars gather identification and medical reports while an application is open.
  const intake = path.startsWith('admissions/') && can('residents.register');
  return DOCUMENT_CATEGORIES.filter((category) => {
    if (intake && category !== 'FINANCIAL') return true;
    if (category === 'MEDICAL_REPORT') return can('medical_history.read');
    if (category === 'IDENTIFICATION' || category === 'FINANCIAL') {
      return can('residents.update') || can('admissions.approve') || can('billing.read');
    }
    return true;
  });
}

async function download(item: DocumentSummary) {
  // Renews an expired session first: a plain link cannot do that.
  await getData('/auth/me');
  Object.assign(document.createElement('a'), {
    href: `/api/v1/documents/${item.id}/download`,
    download: item.fileName,
  }).click();
}

function UploadDialog({
  path,
  replaces,
  onClose,
}: {
  path: string;
  replaces: DocumentSummary | null;
  onClose: () => void;
}) {
  const categories = useCategories(path);
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<string>(replaces?.category ?? 'ADMISSION');
  const [title, setTitle] = useState(replaces?.title ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const upload = useMutation({
    mutationFn: (selected: File) => {
      const form = new FormData();
      form.set('category', category);
      form.set('title', title);
      if (replaces) form.set('replacesId', replaces.id);
      form.set('file', selected);
      return api.request(`/${path}`, { method: 'POST', body: form });
    },
    onSuccess: async () => {
      toast.success('Document uploaded.');
      onClose();
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
      await queryClient.invalidateQueries({ queryKey: ['registration'] });
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={replaces ? 'Upload a new version' : 'Upload a document'}
        description="PDF, PNG or JPEG, at most 8 MB. Files are not scanned for malware."
      >
        <form
          method="post"
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!title.trim()) return setProblem('Give the document a title.');
            if (!file) return setProblem('Choose a file.');
            if (file.size > MAX_BYTES) return setProblem('Files may be at most 8 MB.');
            setProblem('');
            upload.mutate(file);
          }}
        >
          {(problem || upload.error) && (
            <Alert tone="danger">{problem || errorMessage(upload.error)}</Alert>
          )}
          <SelectField
            label="Category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {humanise(value)}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Title"
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <TextField
            label="File"
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            className="[&_input]:py-1.5"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={upload.isPending}>
              Upload
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Documents of a resident or an application; `path` is the owner's documents endpoint. */
export function DocumentsPanel({ path, closed }: { path: string; closed: boolean }) {
  const { can } = useUser();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState<DocumentSummary | 'new' | null>(null);
  const [archiving, setArchiving] = useState<DocumentSummary | null>(null);
  const documents = useQuery({
    queryKey: ['documents', path],
    queryFn: ({ signal }) => getData<DocumentSummary[]>(`/${path}`, signal),
  });
  const mayUpload = can('documents.upload');

  return (
    <Panel
      title="Documents"
      action={
        mayUpload &&
        !closed && (
          <Button size="sm" onClick={() => setUploading('new')}>
            <Upload aria-hidden />
            Upload document
          </Button>
        )
      }
    >
      <Loaded query={documents}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState icon={FileText} title="No documents you can see" />
          ) : (
            <ul aria-label="Documents" className="divide-y">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-medium break-words">{item.title}</p>
                    <p className="text-muted-foreground break-words">
                      {humanise(item.category)} · {item.fileName} · {size(item.sizeBytes)} ·{' '}
                      {item.uploadedBy} · {formatDateTime(item.createdAt)}
                    </p>
                    {item.archivedReason && (
                      <p className="text-muted-foreground">Archived: {item.archivedReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {item.replaced && <Badge>Earlier version</Badge>}
                    {item.archivedAt && <Badge>Archived</Badge>}
                    <PreviewButton
                      href={`/api/v1/documents/${item.id}/download`}
                      title={item.title}
                      mimeType={item.mimeType}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Download ${item.title}`}
                      onClick={() =>
                        void download(item).catch((error) => toast.error(errorMessage(error)))
                      }
                    >
                      <Download aria-hidden />
                      Download
                    </Button>
                    {mayUpload && !closed && !item.replaced && !item.archivedAt && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Replace ${item.title}`}
                          onClick={() => setUploading(item)}
                        >
                          Replace
                        </Button>
                      </>
                    )}
                    {mayUpload && !item.archivedAt && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Archive ${item.title}`}
                        onClick={() => setArchiving(item)}
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {uploading && (
        <UploadDialog
          path={path}
          replaces={uploading === 'new' ? null : uploading}
          onClose={() => setUploading(null)}
        />
      )}
      {archiving && (
        <EntityDialog
          title={`Archive ${archiving.title}`}
          description="The file is kept and stays in the history."
          submitLabel="Archive document"
          schema={archiveDocumentSchema}
          fields={[{ name: 'reason', label: 'Reason' }]}
          defaults={{ reason: '' }}
          onSubmit={async (body) => {
            await send('POST', `/documents/${archiving.id}/archive`, body);
            await queryClient.invalidateQueries({ queryKey: ['documents'] });
          }}
          onClose={() => setArchiving(null)}
        />
      )}
    </Panel>
  );
}
