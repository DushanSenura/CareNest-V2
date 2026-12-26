'use client';

import { Button, Dialog, DialogContent } from '@carenest/ui';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { getData } from '@/lib/api';

/** File types a browser can show without running anything. */
const SHOWN = ['application/pdf', 'image/png', 'image/jpeg'];

/**
 * Shows a picture or PDF in a dialog. It reads the same address as Download, so the same
 * permission is checked and the same audit entry written.
 */
export function PreviewButton({
  href,
  title,
  mimeType,
}: {
  href: string;
  title: string;
  mimeType: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  // The copy in memory goes when the dialog closes.
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  if (!SHOWN.includes(mimeType)) return null;

  const open = async () => {
    // Renews an expired session first.
    await getData('/auth/me');
    const response = await fetch(href, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new Error('The file could not be opened.');
    setUrl(URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: mimeType })));
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Preview ${title}`}
        onClick={() =>
          void open().catch((error: unknown) =>
            toast.error(error instanceof Error ? error.message : 'The file could not be opened.'),
          )
        }
      >
        Preview
      </Button>
      <Dialog open={!!url} onOpenChange={(next) => !next && setUrl(null)}>
        {url && (
          <DialogContent title={title} className="max-w-3xl">
            {mimeType === 'application/pdf' ? (
              <iframe src={url} title={title} className="h-[70dvh] w-full rounded-md border" />
            ) : (
              // A copy held in memory, which the image optimiser cannot fetch.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={title} className="max-h-[70dvh] w-full object-contain" />
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
