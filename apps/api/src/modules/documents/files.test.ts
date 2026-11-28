import { describe, expect, it } from 'vitest';
import { inspectFile, MAX_FILE_BYTES } from './files.js';

const pdf = Buffer.from('%PDF-1.7 fictional');

describe('uploaded files', () => {
  it('identifies a file by its content, not its name', () => {
    expect(inspectFile(pdf, 'scan.png')).toEqual({
      mimeType: 'application/pdf',
      fileName: 'scan.pdf',
    });
  });

  it('refuses other content, whatever it is called', () => {
    expect(() => inspectFile(Buffer.from('<script>alert(1)</script>'), 'form.pdf')).toThrow(/PDF/);
    expect(() => inspectFile(Buffer.from('MZ\u0090\u0000'), 'photo.jpg')).toThrow(/PDF/);
    expect(() => inspectFile(Buffer.alloc(0), 'empty.pdf')).toThrow(/empty/);
  });

  it('limits the size', () => {
    const large = Buffer.concat([pdf, Buffer.alloc(MAX_FILE_BYTES)]);
    expect(() => inspectFile(large, 'large.pdf')).toThrow(/8 MB/);
  });

  it('strips paths and unsafe characters from the name', () => {
    expect(inspectFile(pdf, '..\\..\\etc/pass"wd\r\n.pdf').fileName).toBe('pass wd.pdf');
    expect(inspectFile(pdf, '.hidden').fileName).toBe('document.pdf');
  });
});
