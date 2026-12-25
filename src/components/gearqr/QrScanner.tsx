import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Camera, Flashlight, Keyboard, Nfc, QrCode } from 'lucide-react';
import { parseGearQr } from '../../lib/gearQr';
import { nfcSupport, readNfc } from '../../lib/nfc';

// Scanner til gear: vælg QR (kamera), NFC (tag) eller tast koden. KOPI i GEAR, MY og CHECK
// (src/components/gearqr/) — ret i GEAR og kopiér ud. Bruger telefonens egen QR-læser, når den
// findes (Android/Chrome), ellers jsQR (iPhone). Valget mellem QR og NFC huskes på telefonen.

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
type Mode = 'qr' | 'nfc' | 'key';

const MODE_KEY = 'gear_scan_mode';
const MAX_SIDE = 900;
const SAME_CODE_PAUSE_MS = 2500;

async function makeReader(): Promise<(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => Promise<string | null>> {
  const BD = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (BD) {
    const formats = await BD.getSupportedFormats?.().catch(() => [] as string[]);
    if (formats?.includes('qr_code')) {
      const d = new BD({ formats: ['qr_code'] });
      return async (c) => (await d.detect(c))[0]?.rawValue ?? null;
    }
  }
  const { default: jsQR } = await import('jsqr');
  return async (c, ctx) => jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

function remember(m: Mode) {
  try { localStorage.setItem(MODE_KEY, m); } catch { return; } // privat vindue
}
function savedMode(): Mode {
  try { return localStorage.getItem(MODE_KEY) === 'nfc' ? 'nfc' : 'qr'; } catch { return 'qr'; }
}

const stage: CSSProperties = { position: 'relative', width: '100%', height: 'clamp(200px, 32vh, 300px)', borderRadius: 16, overflow: 'hidden', background: '#020617', color: '#fff' };
const message: CSSProperties = { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center', fontSize: 15, lineHeight: 1.45 };

export default function QrScanner({ onCode, parse = parseGearQr, paused = false, nfc = true }: {
  onCode: (code: string) => void;
  /** Oversæt det scannede til en kode. null = ukendt. Lageret har også ældre koder. */
  parse?: (raw: string) => string | null;
  /** Hold pause, mens et svar vises (kameraet kører videre). */
  paused?: boolean;
  /** Skjul NFC, når det er selve QR-labelen, der skal tjekkes */
  nfc?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(() => (nfc ? savedMode() : 'qr'));
  const [hint, setHint] = useState('');
  const [typed, setTyped] = useState('');
  const live = useRef({ onCode, parse, paused, last: { code: '', at: 0 } });
  useEffect(() => { Object.assign(live.current, { onCode, parse, paused }); });

  /** Fælles for kamera og NFC. true = en ny kode. */
  const take = (raw: string): boolean => {
    const s = live.current;
    if (s.paused) return false;
    const code = s.parse(raw);
    if (!code) { setHint(raw ? 'Det er ikke en TeamBattle-kode' : 'Tagget er tomt eller kunne ikke læses. Hold telefonen stille lidt længere.'); return false; }
    if (code === s.last.code && Date.now() - s.last.at < SAME_CODE_PAUSE_MS) { s.last.at = Date.now(); return false; }
    s.last = { code, at: Date.now() };
    setHint('');
    navigator.vibrate?.(80);
    s.onCode(code);
    return true;
  };

  const choose = (m: Mode) => {
    setMode(m); setHint('');
    if (m !== 'key') remember(m);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = parse(typed);
    if (!code) { setHint('Koden er 6 tegn og står på labelen, fx G7K3PA'); return; }
    setHint(''); setTyped(''); onCode(code);
  };

  return (
    <div data-testid="qr-scanner" style={{ background: '#0b1220', borderRadius: 20, padding: 10, color: '#fff' }}>
      <div role="group" aria-label="Scan med" style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: '1fr', gap: 4, padding: 4, marginBottom: 10, borderRadius: 14, background: '#1e293b' }}>
        {([['qr', 'QR', QrCode], ['nfc', 'NFC', Nfc], ['key', 'Tast', Keyboard]] as const).filter(([m]) => nfc || m !== 'nfc').map(([m, label, Icon]) => (
          <button key={m} type="button" aria-pressed={mode === m} data-testid={`scan-mode-${m}`} onClick={() => choose(m)}
            style={{ minHeight: 44, borderRadius: 11, border: 'none', cursor: 'pointer', font: 'inherit', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#fff', background: mode === m ? '#c2410c' : 'transparent' }}>
            <Icon size={19} color="#fff" aria-hidden /> {label}
          </button>
        ))}
      </div>
      {mode === 'qr' && <CameraStage take={take} />}
      {mode === 'nfc' && <NfcStage take={take} />}
      {mode === 'key' && (
        <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus placeholder="Fx G7K3PA" aria-label="Kode fra labelen" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            style={{ flex: 1, minWidth: 0, minHeight: 52, padding: '0 14px', borderRadius: 12, border: '1px solid #64748b', background: '#1e293b', color: '#fff', font: 'inherit', fontSize: 18, textTransform: typed ? 'uppercase' : 'none' }} />
          <button type="submit" style={{ minWidth: 84, borderRadius: 12, border: 'none', background: '#c2410c', color: '#fff', font: 'inherit', fontWeight: 800, fontSize: 16, cursor: 'pointer' }}>Find</button>
        </form>
      )}
      {hint && <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 600, color: '#fff', background: '#991b1b', borderRadius: 10, padding: '8px 12px' }}>{hint}</p>}
    </div>
  );
}

function CameraStage({ take }: { take: (raw: string) => boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const cb = useRef(take);
  useEffect(() => { cb.current = take; });
  const [state, setState] = useState<'starting' | 'on' | 'denied' | 'none'>('starting');
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null); // null = telefonen har ikke lygte i browseren

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let timer = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setState('none'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      } catch (e) {
        if (alive) setState((e as Error).name === 'NotAllowedError' ? 'denied' : 'none');
        return;
      }
      const v = video.current;
      if (!alive || !v) { stream.getTracks().forEach((t) => t.stop()); return; }
      track.current = stream.getVideoTracks()[0];
      if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch(false);
      v.srcObject = stream;
      await v.play().catch(() => {});
      const read = await makeReader();
      if (!alive) return;
      setState('on');
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const tick = async () => {
        if (!alive) return;
        if (v.readyState >= 2 && v.videoWidth) {
          // Kun midten af billedet (rammen): små labels får flere pixels, og læsningen er hurtigere
          const side = Math.min(v.videoWidth, v.videoHeight) * 0.8;
          const out = Math.min(MAX_SIDE, Math.round(side));
          canvas.width = canvas.height = out;
          ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, out, out);
          const raw = await read(canvas, ctx).catch(() => null);
          if (alive && raw && cb.current(raw)) {
            setFlash(true);
            window.setTimeout(() => alive && setFlash(false), 350);
          }
        }
        timer = window.setTimeout(tick, 140);
      };
      tick();
    })();
    return () => { alive = false; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  const light = async () => {
    const on = !torch;
    await track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setTorch(on), () => setTorch(null));
  };
  const text = state === 'starting' ? 'Starter kameraet …'
    : state === 'denied' ? 'Giv adgang til kameraet i telefonens indstillinger, eller vælg «Tast».'
      : state === 'none' ? 'Intet kamera fundet. Vælg «Tast», og skriv koden fra labelen.' : '';

  return (
    <div style={stage}>
      <video ref={video} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', display: state === 'on' ? 'block' : 'none' }} />
      {state === 'on' && (
        <div aria-hidden style={{ position: 'absolute', top: '50%', left: '50%', height: '68%', aspectRatio: '1 / 1', transform: 'translate(-50%, -50%)', borderRadius: 20, border: `4px solid ${flash ? '#10b981' : '#fff'}`, boxShadow: '0 0 0 999px rgba(0,0,0,.35)', transition: 'border-color .15s' }} />
      )}
      {torch != null && (
        <button type="button" onClick={() => void light()} aria-pressed={torch} aria-label="Lygte"
          style={{ position: 'absolute', right: 10, bottom: 10, width: 48, height: 48, borderRadius: 24, border: 'none', background: torch ? '#c2410c' : 'rgba(15,23,42,.85)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
          <Flashlight size={22} color="#fff" aria-hidden />
        </button>
      )}
      {text && <div role="status" style={message}><Camera size={30} color="#fff" aria-hidden />{text}</div>}
    </div>
  );
}

function NfcStage({ take }: { take: (raw: string) => boolean }) {
  const cb = useRef(take);
  useEffect(() => { cb.current = take; });
  const support = nfcSupport();
  const [state, setState] = useState<'starting' | 'on' | 'off'>('starting');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (support !== 'yes') return;
    const stop = new AbortController();
    readNfc((t) => cb.current(t), stop.signal).then(() => setState('on'), (e: Error) => { if (e.name !== 'AbortError') setState('off'); });
    return () => stop.abort();
  }, [support, tries]);

  let body;
  if (support === 'no') {
    body = <><strong style={{ fontSize: 17 }}>NFC i appen kræver Chrome på Android</strong><span>iPhone: hold toppen af telefonen mod tagget, og tryk på beskeden, der dukker op.</span></>;
  } else if (support === 'frame') {
    body = <><strong style={{ fontSize: 17 }}>NFC virker ikke i det her vindue</strong><span>Åbn siden i sit eget vindue, eller brug QR.</span></>;
  } else if (state === 'off') {
    body = <><strong style={{ fontSize: 17 }}>NFC er slået fra</strong><span>Slå NFC til i telefonens indstillinger, og giv siden lov.</span>
      <button type="button" onClick={() => { setState('starting'); setTries((n) => n + 1); }} style={{ minHeight: 48, padding: '0 20px', borderRadius: 12, border: 'none', background: '#c2410c', color: '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>Prøv igen</button></>;
  } else {
    body = <strong style={{ fontSize: 18 }}>{state === 'on' ? 'Hold telefonen mod tagget' : 'Slår NFC til …'}</strong>;
  }
  return (
    <div style={stage}>
      <div role="status" style={message}><Nfc size={56} color="#fff" aria-hidden />{body}</div>
    </div>
  );
}
