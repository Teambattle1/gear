import qrcode from "qrcode-generator";
import { qrLink, type GearQrItem } from "./gearQr";

/**
 * Labels til Brother P-touch (TZe-tape). Al tegning sker ét sted (canvas), så visning, PDF og
 * billeder er ens. Målene følger printerens punkter (180 pr. tomme): hvert QR-felt er et helt
 * antal punkter, ellers bliver kanterne slørede på smal tape.
 */
export const TAPES = [
  { mm: 12, printMm: 9.8 },
  { mm: 18, printMm: 15.8 },
  { mm: 24, printMm: 18 },
  { mm: 36, printMm: 32 },
] as const;
export type TapeMm = (typeof TAPES)[number]["mm"];

const DOT = 25.4 / 180; // mm pr. printerpunkt
const PX = 4; // pixels pr. printerpunkt (720 dpi)
/** mm → pixels, altid et helt antal printerpunkter */
const mm = (v: number) => Math.round(v / DOT) * PX;
const snap = (px: number) => Math.round(px / PX) * PX;
const FONT = "Arial, Helvetica, sans-serif";
const MAX_TEXT_MM = 60;

function matrix(code: string) {
  const q = qrcode(0, "M");
  q.addData(qrLink(code), "Alphanumeric");
  q.make();
  return q;
}

/** Tegner én label. `width` på canvas = labelens længde på tapen, `height` = tapens bredde. */
export function drawLabel(item: GearQrItem, tape: TapeMm): HTMLCanvasElement {
  const { printMm } = TAPES.find((t) => t.mm === tape)!;
  const q = matrix(item.qr_code);
  const n = q.getModuleCount();
  const cell = Math.floor(printMm / DOT / n) * PX;
  const qr = cell * n;
  const H = mm(tape);
  const quiet = Math.max(cell * 4, mm(2));

  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const lines = [
    { text: item.label, size: 0.36, weight: 800 },
    { text: item.activity_name || "", size: 0.2, weight: 400 },
    { text: `${item.qr_code}  TeamBattle`, size: 0.2, weight: 700 },
  ].filter((l) => l.text);
  const measured = lines.map((l) => {
    let px = l.size * qr;
    ctx.font = `${l.weight} ${px}px ${FONT}`;
    const w = ctx.measureText(l.text).width;
    if (w > mm(MAX_TEXT_MM)) px *= mm(MAX_TEXT_MM) / w;
    return { ...l, px, w: Math.min(w, mm(MAX_TEXT_MM)) };
  });
  const textW = Math.max(...measured.map((l) => l.w));

  c.height = H;
  c.width = snap(quiet + qr + quiet + textW + mm(3));
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, H);
  ctx.fillStyle = "#000";
  const top = snap((H - qr) / 2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) ctx.fillRect(quiet + x * cell, top + y * cell, cell, cell);

  const gap = qr * 0.06;
  let y = (H - measured.reduce((s, l) => s + l.px, 0) - gap * (measured.length - 1)) / 2;
  ctx.textBaseline = "middle";
  for (const l of measured) {
    ctx.font = `${l.weight} ${l.px}px ${FONT}`;
    ctx.fillText(l.text, quiet + qr + quiet, y + l.px / 2);
    y += l.px + gap;
  }
  return c;
}

const fileName = (s: string) => s.replace(/[^\p{L}\p{N}._ -]+/gu, " ").replace(/\s+/g, " ").trim();

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Del labelen til Brothers app på telefonen, eller hent den på computeren. */
export async function shareLabels(items: GearQrItem[], tape: TapeMm) {
  const files = await Promise.all(items.map((i) => labelPng(i, tape)));
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files })) await navigator.share({ files });
  else files.forEach((f) => download(f, f.name));
}

const TAPE_KEY = "gear_label_tape";
export function savedTape(): TapeMm {
  try {
    const v = Number(localStorage.getItem(TAPE_KEY));
    if (TAPES.some((t) => t.mm === v)) return v as TapeMm;
  } catch { /* privat vindue */ }
  return 18;
}
export function saveTape(t: TapeMm) {
  try { localStorage.setItem(TAPE_KEY, String(t)); } catch { /* privat vindue */ }
}

/** PDF med én side pr. label i tapens præcise bredde (P-touch-driveren klipper mellem siderne). */
export async function labelsPdf(items: GearQrItem[], tape: TapeMm): Promise<Blob> {
  const { default: JsPdf } = await import("jspdf");
  let doc: InstanceType<typeof JsPdf> | null = null;
  for (const item of items) {
    const c = drawLabel(item, tape);
    const len = (c.width / PX) * DOT;
    if (!doc) doc = new JsPdf({ unit: "mm", format: [len, tape], orientation: "l", compress: true });
    else doc.addPage([len, tape], "l");
    doc.addImage(c.toDataURL("image/png"), "PNG", 0, 0, len, tape, undefined, "FAST");
    c.width = 0; // frigiv hukommelse med det samme (telefoner)
  }
  return doc!.output("blob");
}

export async function labelPng(item: GearQrItem, tape: TapeMm): Promise<File> {
  const blob = await new Promise<Blob | null>((r) => drawLabel(item, tape).toBlob(r, "image/png"));
  if (!blob) throw new Error("Kunne ikke lave billedet");
  return new File([blob], `${fileName(`${item.label} ${item.qr_code}`)}.png`, { type: "image/png" });
}

/** Database til P-touch Editor: feltet «Link» bruges som QR-kode i jeres egen skabelon. */
export function labelsCsv(items: GearQrItem[]): Blob {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [["Navn", "Aktivitet", "Kode", "Link"], ...items.map((i) => [i.label, i.activity_name || "", i.qr_code, qrLink(i.qr_code)])];
  return new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
}
