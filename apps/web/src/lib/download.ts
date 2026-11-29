import { API_BASE_PATH } from '@carenest/constants';
import { getData } from './api';

function save(filename: string, href: string): void {
  Object.assign(document.createElement('a'), { href, download: filename }).click();
}

function saveBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  save(filename, url);
  URL.revokeObjectURL(url);
}

/** Saves text the server returned as a file. */
export function downloadText(filename: string, text: string, type: string): void {
  saveBlob(filename, new Blob([text], { type }));
}

/** Saves a file the server returned as base64. */
export function downloadBase64(filename: string, content: string, type: string): void {
  const bytes = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
  saveBlob(filename, new Blob([bytes], { type }));
}

/** Downloads a stored file through the API, which checks access again. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  // Renews an expired session first: a plain link cannot do that.
  await getData('/auth/me');
  save(filename, `${API_BASE_PATH}/${path}`);
}
