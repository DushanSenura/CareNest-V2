import { BadRequestException } from '@nestjs/common';

/** Kept below the web server's request body limit. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

const TYPES = [
  { mime: 'application/pdf', extensions: ['pdf'], signature: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  {
    mime: 'image/png',
    extensions: ['png'],
    signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'], signature: [0xff, 0xd8, 0xff] },
] as const;

const refused = (message: string) =>
  new BadRequestException({
    code: 'FILE_REFUSED',
    message,
    details: [{ path: 'file', message }],
  });

/** Control characters, path separators and characters Windows or headers cannot carry. */
const UNSAFE = /[\p{Cc}<>:"/\\|?*]+/gu;

/**
 * Accepts a file by what its content starts with, never by the name or type the client claims.
 * Malware scanning is a separate step, `StorageService.assertClean`, and runs only where a
 * scanner is configured.
 */
export function inspectFile(buffer: Buffer, originalName: string) {
  if (buffer.length === 0) throw refused('The file is empty.');
  if (buffer.length > MAX_FILE_BYTES) throw refused('Files may be at most 8 MB.');
  const type = TYPES.find((candidate) =>
    candidate.signature.every((byte, index) => buffer[index] === byte),
  );
  if (!type) throw refused('Only PDF, PNG and JPEG files are accepted.');

  const base = originalName.split(/[/\\]/).pop() ?? '';
  const stem = base
    .replace(/\.[^.]*$/, '')
    .replace(UNSAFE, ' ')
    .replace(/^[.\s]+|\s+$/g, '')
    .slice(0, 120);
  const claimed = /\.([^.]+)$/.exec(base)?.[1]?.toLowerCase();
  const extension = (type.extensions as readonly string[]).includes(claimed ?? '')
    ? claimed!
    : type.extensions[0];
  return { mimeType: type.mime, fileName: `${stem || 'document'}.${extension}` };
}
