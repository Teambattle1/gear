// NFC-tags i browseren (25/12-2026). KOPI i GEAR, MY og CHECK (src/lib/nfc.ts) — ret i GEAR og kopiér ud.
// Virker kun i Chrome på Android, og kun når siden ikke vises inde i en anden app (iframe). iPhone kan ikke
// skrive fra browseren, men læser selv taggets link: hold toppen af telefonen mod tagget.

interface NdefRecord { recordType: string; data?: DataView; encoding?: string }
interface NdefReader {
  scan(o: { signal: AbortSignal }): Promise<void>;
  write(m: { records: { recordType: string; data: string }[] }, o: { overwrite: boolean; signal: AbortSignal }): Promise<void>;
  onreading: ((e: { message: { records: NdefRecord[] } }) => void) | null;
  onreadingerror: (() => void) | null;
}
const Ndef = () => (window as unknown as { NDEFReader?: new () => NdefReader }).NDEFReader;

export function nfcSupport(): 'yes' | 'frame' | 'no' {
  if (!Ndef()) return 'no';
  return window.self === window.top ? 'yes' : 'frame';
}

const text = (r: NdefRecord) => (r.data ? new TextDecoder(r.encoding || 'utf-8').decode(r.data) : '');

/** Læs tags, til signalet afbrydes. '' = et tag uden indhold eller et, der ikke kunne læses. */
export async function readNfc(onTag: (text: string) => void, signal: AbortSignal) {
  const reader = new (Ndef()!)();
  reader.onreading = (e) => onTag(e.message.records.map(text).find(Boolean) ?? '');
  reader.onreadingerror = () => onTag('');
  await reader.scan({ signal });
}

/** Skriv linket på det næste tag, der holdes mod telefonen. Uden overwrite afvises et tag, der allerede er i brug
 *  (NotAllowedError), så man ikke kommer til at skrive oven i det tag, man lige har sat på. */
export async function writeNfc(url: string, overwrite: boolean, signal: AbortSignal) {
  await new (Ndef()!)().write({ records: [{ recordType: 'url', data: url }] }, { overwrite, signal });
}

/** Har siden allerede fået lov til NFC? Ellers skal der trykkes på en knap først. */
export const nfcAllowed = async () => (await navigator.permissions?.query({ name: 'nfc' as PermissionName }).catch(() => null))?.state === 'granted';
