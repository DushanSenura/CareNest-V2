/**
 * Formats human-readable references such as `ADM-2026-00001` or `NU-00001`.
 * Formatting only: the sequence number must be allocated atomically by the database.
 */
export function formatReference(prefix: string, sequence: number, year?: number): string {
  if (!/^[A-Z]{2,5}$/.test(prefix)) throw new RangeError(`Invalid reference prefix: ${prefix}`);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError(`Sequence must be a positive integer, received ${sequence}`);
  }
  if (year !== undefined && !(Number.isInteger(year) && year >= 1000 && year <= 9999)) {
    throw new RangeError(`Invalid reference year: ${year}`);
  }
  const parts = [prefix, year, String(sequence).padStart(5, '0')];
  return parts.filter((part) => part !== undefined).join('-');
}
