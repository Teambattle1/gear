import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Camera, RotateCcw, Square, Video } from 'lucide-react';

// Kort video af en fejl: optag, se den, tag om. KOPI i GEAR og MY (src/components/gearqr/) — ret i GEAR og
// kopiér ud. Kan browseren ikke optage, bruges telefonens eget kamera. Uploades først, når meldingen sendes.

const MAX_S = 20;
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
const stage: CSSProperties = { position: 'relative', width: '100%', aspectRatio: '4 / 3', maxHeight: '52vh', borderRadius: 16, overflow: 'hidden', background: '#020617', color: '#fff' };
const fill: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' };
const alt: CSSProperties = { position: 'relative', flex: 1, minHeight: 48, borderRadius: 12, border: '1px solid #475569', background: '#1e293b', color: '#fff', font: 'inherit', fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' };
const hidden: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' };

const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export default function VideoClip({ file, onChange }: { file: File | null; onChange: (f: File | null) => void }) {
  const [state, setState] = useState<'idle' | 'starting' | 'rec' | 'blocked'>(canRecord() ? 'idle' : 'blocked');
  const [left, setLeft] = useState(MAX_S);
  const [url, setUrl] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; timer: number } | null>(null);

  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const stop = () => { if (rec.current?.r.state === 'recording') rec.current.r.stop(); };
  useEffect(() => () => {
    window.clearInterval(rec.current?.timer);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }, []);

  const start = async () => {
    setState('starting');
    const ask = (audio: boolean) => navigator.mediaDevices.getUserMedia({ audio, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    let stream: MediaStream;
    try { stream = await ask(true).catch(() => ask(false)); } catch { setState('blocked'); return; }
    if (!video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 64_000 });
    const parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      window.clearInterval(rec.current?.timer);
      if (!rec.current) return; // lukket undervejs
      rec.current = null;
      const type = (r.mimeType || 'video/webm').split(';')[0];
      setState('idle');
      if (parts.length) onChange(new File(parts, `fejl.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type }));
    };
    video.current.srcObject = stream;
    void video.current.play().catch(() => {});
    r.start(1000);
    const end = Date.now() + MAX_S * 1000;
    setLeft(MAX_S);
    const timer = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (!s) stop();
    }, 250);
    rec.current = { r, stream, timer };
    setState('rec');
  };

  const pick = (list: FileList | null) => { if (list?.[0]) onChange(list[0]); };

  if (file && url) {
    return (
      <div>
        <div style={stage}>
          {file.type.startsWith('image/')
            ? <img src={url} alt="Billede af fejlen" style={fill} />
            : <video src={url} controls playsInline data-testid="clip-preview" style={{ ...fill, objectFit: 'contain' }} />}
        </div>
        <div style={{ display: 'flex', marginTop: 8 }}>
          <button type="button" style={alt} onClick={() => onChange(null)}><RotateCcw size={18} color="#fff" aria-hidden /> Tag om</button>
        </div>
      </div>
    );
  }
  const recording = state === 'rec' || state === 'starting';
  return (
    <div>
      {recording ? (
        <div style={stage}>
          <video ref={video} muted playsInline style={fill} />
          <p style={{ position: 'absolute', top: 10, left: 10, right: 10, margin: 0, padding: '8px 12px', borderRadius: 10, background: 'rgba(2,6,23,.8)', fontSize: 15, fontWeight: 700, textAlign: 'center' }}>Peg på fejlen, og sig, hvad der er galt</p>
          <button type="button" onClick={stop} disabled={state === 'starting'} data-testid="clip-stop"
            style={{ position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', minHeight: 56, padding: '0 22px', borderRadius: 28, border: 'none', background: '#dc2626', color: '#fff', font: 'inherit', fontSize: 17, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            <Square size={18} color="#fff" fill="#fff" aria-hidden /> {state === 'starting' ? 'Starter …' : `Stop · ${left} sek.`}
          </button>
        </div>
      ) : state === 'blocked' ? (
        <label style={{ ...alt, minHeight: 64, background: '#c2410c', border: 'none', fontSize: 17, fontWeight: 800 }}>
          <Video size={24} color="#fff" aria-hidden /> Optag video
          <input type="file" accept="video/*" capture="environment" aria-label="Optag video" style={hidden} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        </label>
      ) : (
        <button type="button" onClick={() => void start()} data-testid="clip-start" style={{ ...alt, width: '100%', minHeight: 64, background: '#c2410c', border: 'none', fontSize: 17, fontWeight: 800 }}>
          <Video size={24} color="#fff" aria-hidden /> Optag video
        </button>
      )}
      {!recording && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <label style={alt}>
            <Camera size={18} color="#fff" aria-hidden /> Tag et billede i stedet
            <input type="file" accept="image/*" capture="environment" aria-label="Tag et billede" style={hidden} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          </label>
        </div>
      )}
    </div>
  );
}
