'use client';

import type { DocumentCategory } from '@carenest/types';
import { Button, Card, cn, SelectField } from '@carenest/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { DocumentsPanel, useCategories } from '@/features/residents/documents-panel';
import { api, errorMessage } from '@/lib/api';
import { humanise } from '@/lib/format';

const MAX_BYTES = 8 * 1024 * 1024;

interface Item {
  key: number;
  file: File;
  category: DocumentCategory;
  state: 'waiting' | 'uploading' | 'done' | 'failed';
  problem?: string;
}

/** Several files at once, each uploaded, and retried, on its own. */
export function RegistrationDocuments({
  id,
  closed,
  initial,
}: {
  id: string;
  closed: boolean;
  initial: DocumentCategory;
}) {
  const path = `admissions/applications/${id}/documents`;
  const categories = useCategories(path);
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<DocumentCategory>(initial);
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const next = useRef(0);
  const queue = useRef(Promise.resolve());

  const update = (key: number, change: Partial<Item>) =>
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const send = (item: Item) => {
    queue.current = queue.current.then(async () => {
      update(item.key, { state: 'uploading', problem: undefined });
      const form = new FormData();
      form.set('category', item.category);
      form.set('title', item.file.name.replace(/\.[^.]*$/, '').slice(0, 160) || 'Document');
      form.set('file', item.file);
      try {
        await api.request(`/${path}`, { method: 'POST', body: form });
        update(item.key, { state: 'done' });
        await queryClient.invalidateQueries({ queryKey: ['documents'] });
        await queryClient.invalidateQueries({ queryKey: ['registration', id] });
      } catch (error) {
        update(item.key, { state: 'failed', problem: errorMessage(error) });
      }
    });
  };

  const add = (files: FileList | null) => {
    const added = [...(files ?? [])].map((file): Item => {
      const tooBig = file.size > MAX_BYTES;
      return {
        key: next.current++,
        file,
        category,
        state: tooBig ? 'failed' : 'waiting',
        problem: tooBig ? 'Files may be at most 8 MB.' : undefined,
      };
    });
    setItems((all) => [...all, ...added]);
    added.filter((item) => item.state === 'waiting').forEach(send);
  };

  return (
    <div className="grid min-w-0 gap-4">
      {!closed && (
        <Card className="grid gap-3 p-4">
          <h3 className="font-semibold">Upload files</h3>
          <SelectField
            label="Category of the next files"
            value={category}
            onChange={(event) => setCategory(event.target.value as DocumentCategory)}
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {humanise(value)}
              </option>
            ))}
          </SelectField>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              add(event.dataTransfer.files);
            }}
            className={cn(
              'grid min-h-28 cursor-pointer place-items-center gap-1 rounded-lg border-2 border-dashed p-4 text-center text-sm focus-within:border-ring',
              over && 'border-primary bg-primary/10',
            )}
          >
            <Upload aria-hidden className="size-5 text-primary" />
            <span className="font-medium">Drop files here, or browse files</span>
            <span className="text-muted-foreground">
              PDF, PNG or JPEG, at most 8 MB each. Files are not scanned for malware.
            </span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => {
                add(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
          {items.length > 0 && (
            <ul aria-label="Uploads" aria-live="polite" className="divide-y text-sm">
              {items.map((item) => (
                <li key={item.key} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 break-words">
                    {item.file.name} · {Math.max(1, Math.round(item.file.size / 1024))} KB
                  </span>
                  <span className={item.state === 'failed' ? 'text-danger' : undefined}>
                    {item.problem ?? humanise(item.state.toUpperCase())}
                  </span>
                  {item.state === 'failed' && item.file.size <= MAX_BYTES && (
                    <Button variant="secondary" size="sm" onClick={() => send(item)}>
                      Retry
                    </Button>
                  )}
                  {(item.state === 'failed' || item.state === 'done') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Clear ${item.file.name} from this list`}
                      onClick={() => setItems((all) => all.filter((x) => x.key !== item.key))}
                    >
                      Clear
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <DocumentsPanel path={path} closed={closed} />
    </div>
  );
}
