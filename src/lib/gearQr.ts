import { supabase } from './supabase';

// GEAR-QR og NFC (25/12-2026). KOPI i GEAR, MY og CHECK (src/lib/gearQr.ts) — ret i GEAR og kopiér ud.
// QR-label og NFC-tag indeholder det samme link: HTTPS://GEAR.EVENTDAY.DK/Q/<kode>.
// G = gear, K = boks i et sæt, T = tablet, P = palle/boks, E = løs enhed og R…-række-palle = reolplads på
// lageret (alle i gear_qr_v, låst af databasen). L = punkt på en pakkeliste (laves i CHECK).

const CODE = /(?:^|\/q\/|[?&](?:gqr|scan)=)([GKTPEL][A-HJKMNP-Z2-9]{5}|R[A-HJKMNP-Z2-9]{5}-\d{1,2}-\d{1,2})(?:$|[/?#&])/i;

/** VERSALER med vilje: så fylder QR-koden mindst muligt og kan læses på 12 mm tape. */
export const qrLink = (code: string) => `HTTPS://GEAR.EVENTDAY.DK/Q/${code}`;

/** Koden fra et scannet link, en sti eller en indtastet kode — ellers null. */
export function parseGearQr(text: string | null | undefined): string | null {
  const m = String(text || '').trim().match(CODE);
  return m ? m[1].toUpperCase() : null;
}

export interface GearFaultInfo { id: string; text: string; at: string | null; by: string | null; put_aside: boolean; video: string | null }

export interface GearQrItem {
  qr_code: string;
  kind: 'gear' | 'box' | 'tablet' | 'pallet' | 'item' | 'slot';
  item_id: string;
  gear_id: string | null;
  label: string;
  type_name: string | null;
  activity_id: string | null;
  activity_name: string | null;
  location: string | null;
  color_code: string | null;
  image_url: string | null;
  out_of_service: boolean;
  out_of_service_reason: string | null;
  /** Kontorets note til instruktøren */
  note: string | null;
  /** Et anlæg (fx TeamLazer RØD) består af så mange dele, der scannes hver for sig */
  parts: number;
  /** Seneste fejl, der ikke er løst */
  fault: GearFaultInfo | null;
}

/** Slå en kode op. null = findes ikke (fx slettet gear). Kaster ved netværks-/adgangsfejl. */
export async function fetchGearByQr(code: string): Promise<GearQrItem | null> {
  const { data, error } = await supabase.from('gear_qr_v').select('*').eq('qr_code', code).maybeSingle();
  if (error) throw error;
  return data as GearQrItem | null;
}

// «Dagens opgave» er i gang på denne telefon. Så lander et scan med telefonens eget kamera (eller iPhones
// egen NFC-læsning) på listen i MY i stedet for på fejlmeldingen. Cookie, fordi GEAR og MY er to domæner.
const FLOW_COOKIE = 'eventday_flow';
export interface ActiveFlow { job: string; phase: 'pack' | 'location' | 'unpack' }
const TRIN = { pack: 'pak', location: 'sted', unpack: 'ud' };
/** Listen i MY, der er i gang, med det scannede */
export const flowUrl = (f: ActiveFlow, code: string) => `https://my.eventday.dk/?job=${f.job}&trin=${TRIN[f.phase]}&scan=${code}`;

export function activeFlow(): ActiveFlow | null {
  const m = document.cookie.match(/(?:^|; )eventday_flow=([0-9a-f-]{36})\.(pack|location|unpack)/);
  return m ? { job: m[1], phase: m[2] as ActiveFlow['phase'] } : null;
}

export function setActiveFlow(f: ActiveFlow | null) {
  const domain = location.hostname.endsWith('eventday.dk') ? '; domain=.eventday.dk' : '';
  document.cookie = `${FLOW_COOKIE}=${f ? `${f.job}.${f.phase}` : ''}; path=/; max-age=${f ? 12 * 3600 : 0}; samesite=lax; secure${domain}`;
}
