import { BadRequestException, StreamableFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_FILE_BYTES } from '../modules/documents/files.js';

/** One file and a few short fields. */
export const SingleFile = () =>
  UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4, fieldSize: 2_000 },
    }),
  );

export function requireFile<T>(file: T | undefined): T {
  if (!file) {
    throw new BadRequestException({
      code: 'FILE_REFUSED',
      message: 'Choose a file.',
      details: [{ path: 'file', message: 'Choose a file.' }],
    });
  }
  return file;
}

/** Saved, never displayed in the application's origin. */
export const attachment = (file: {
  stream: ConstructorParameters<typeof StreamableFile>[0];
  fileName: string;
  mimeType: string;
  size: number;
}) =>
  new StreamableFile(file.stream as never, {
    type: file.mimeType,
    length: file.size,
    disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
  });
