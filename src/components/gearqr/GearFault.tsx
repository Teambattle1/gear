import { useEffect, useState, type CSSProperties } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, PackageX, QrCode, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fetchGearByQr, type GearQrItem } from '../../lib/gearQr';
import VideoClip from './VideoClip';

// Scannet gear → fejlmelding med video. KOPI i GEAR og MY (src/components/gearqr/) — ret i GEAR og kopiér ud.
// RPC gear_fault_report lægger fejlen i gearets log, sætter det ude af drift, når det er lagt fra, og sender
// den til den fælles liste «Fejl & mangler» (opgave til Maria + mail). Løst ét sted = løst alle steder.

const BUCKET = 'fejl-media';
const QUICK = ['Virker ikke', 'Knækket', 'Mangler en del', 'Batteri eller strøm'];
const box: CSSProperties = { background: '#1e293b', border: '1px solid #334155', borderRadius: 16, padding: 16 };
const bigBtn: CSSProperties = { width: '100%', minHeight: 56, borderRadius: 14, border: 'none', color: '#fff', font: 'inherit', fontSize: 17, fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: '#c2410c' };
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', borderRadius: 12, border: '1px solid #475569', background: '#0f172a', color: '#fff', padding: 12, fontSize: 16, fontFamily: 'inherit' };
const label: CSSProperties = { display: 'block', fontSize: 16, fontWeight: 800, color: '#fff', margin: '20px 0 8px' };

export function GearHead({ item }: { item: GearQrItem }) {
  return (
    <div style={{ ...box, color: '#fff' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        {item.image_url
          ? <img src={item.image_url} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 12, flex: 'none' }} />
          : <span style={{ width: 64, height: 64, borderRadius: 12, background: '#c2410c', display: 'grid', placeItems: 'center', flex: 'none' }}><QrCode size={30} color="#fff" aria-hidden /></span>}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{item.label}</div>
          <div style={{ fontSize: 14, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: '2px 10px', marginTop: 4 }}>
            <span>{item.activity_name}</span>
            {item.location && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><MapPin size={13} color="#fff" aria-hidden />{item.location}</span>}
            <span>{item.qr_code}</span>
          </div>
        </div>
      </div>
      {(item.fault || item.out_of_service) && (
        <p style={{ margin: '12px 0 0', borderRadius: 12, padding: '10px 12px', background: '#7f1d1d', fontSize: 15, fontWeight: 700, lineHeight: 1.4 }}>
          {item.out_of_service ? 'Ude af drift' : 'Fejl er meldt'}: {item.fault?.text || item.out_of_service_reason || 'ingen beskrivelse'}
          {item.fault?.video && <> · <a href={item.fault.video} target="_blank" rel="noreferrer" style={{ color: '#fff' }}>Se video</a></>}
        </p>
      )}
      {item.note && <p style={{ margin: '12px 0 0', fontSize: 15, color: '#fef3c7', lineHeight: 1.4 }}>{item.note}</p>}
    </div>
  );
}

export interface FaultContext { job: string; phase: 'pack' | 'location' | 'unpack' }

export default function GearFault({ code, item: known, reporter, context, onSent, onScanAgain }: {
  code: string;
  /** Er gearet allerede slået op (Dagens opgave), hentes det ikke igen */
  item?: GearQrItem;
  reporter: string;
  context?: FaultContext;
  /** Kaldes, når fejlen er gemt. Uden den vises kvitteringen her. */
  onSent?: (putAside: boolean) => void;
  onScanAgain: () => void;
}) {
  const [item, setItem] = useState<GearQrItem | null>(known ?? null);
  const [load, setLoad] = useState<'loading' | 'ok' | 'missing' | 'error'>(known ? 'ok' : 'loading');
  const [tries, setTries] = useState(0);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [aside, setAside] = useState(true);
  const [urgent, setUrgent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<{ file: File; url: string } | null>(null);
  const [step, setStep] = useState<'form' | 'video' | 'saving' | 'sent'>('form');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (known) return;
    let alive = true;
    setLoad('loading'); setItem(null); setStep('form'); setText(''); setFile(null); setAside(true); setUrgent(false); setErr('');
    fetchGearByQr(code)
      .then((g) => { if (alive) { setItem(g); setLoad(g ? 'ok' : 'missing'); } })
      .catch(() => { if (alive) setLoad('error'); });
    return () => { alive = false; };
  }, [code, tries, known]);

  const who = (reporter || name).trim();
  const busy = step === 'video' || step === 'saving';
  const missing = !file && text.trim().length < 3 ? 'Optag en video, eller skriv, hvad der er galt' : who.length < 2 ? 'Skriv dit navn' : '';

  const send = async () => {
    if (!item || busy) return;
    if (missing) { setErr(missing); return; }
    setErr('');
    let url = uploaded && uploaded.file === file ? uploaded.url : '';
    if (file && !url) {
      setStep('video');
      const ext = (file.name.split('.').pop() || 'mp4').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const path = `${new Date().toISOString().slice(0, 7)}/gear-${item.qr_code}-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'video/mp4' });
      if (error) { setStep('form'); setErr('Videoen kunne ikke sendes. Den er her stadig: find bedre net, og prøv igen.'); return; }
      url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      setUploaded({ file, url });
    }
    setStep('saving');
    const { data, error } = await supabase.rpc('gear_fault_report', {
      p: {
        code: item.qr_code, text: text.trim(), by: who, put_aside: aside, haster: urgent, job: context?.job, phase: context?.phase,
        media: url ? [{ url, type: file?.type.startsWith('image/') ? 'image' : 'video' }] : [],
      },
    });
    if (error || !(data as { found?: boolean } | null)?.found) { setStep('form'); setErr('Fejlen blev ikke gemt. Tjek nettet, og prøv igen.'); return; }
    if (onSent) onSent(aside); else setStep('sent');
  };

  if (load === 'loading') return <div style={{ ...box, color: '#cbd5e1' }} role="status">Finder gearet …</div>;
  if (load !== 'ok' || !item) {
    return (
      <div style={{ ...box, color: '#fff' }}>
        <strong style={{ fontSize: 18 }}>{load === 'missing' ? `Koden ${code} findes ikke` : 'Kunne ikke hente gearet'}</strong>
        <p style={{ color: '#cbd5e1', fontSize: 15, margin: '6px 0 14px' }}>{load === 'missing' ? 'Gearet er måske slettet. Scan en anden label.' : 'Tjek forbindelsen, og prøv igen.'}</p>
        <button type="button" style={bigBtn} onClick={load === 'missing' ? onScanAgain : () => setTries((n) => n + 1)}>{load === 'missing' ? 'Scan igen' : 'Prøv igen'}</button>
      </div>
    );
  }
  if (step === 'sent') {
    return (
      <div style={{ ...box, color: '#fff', textAlign: 'center', padding: 28 }} data-testid="fault-sent">
        <CheckCircle2 size={60} color="#34d399" style={{ margin: '0 auto 12px', display: 'block' }} aria-hidden />
        <strong style={{ fontSize: 21 }}>Fejlen er meldt</strong>
        <p style={{ color: '#cbd5e1', fontSize: 15, lineHeight: 1.45, margin: '6px 0 20px' }}>
          {aside ? `${item.label} er taget ud af drift. Læg den til det defekte gear.` : `${item.label} kan stadig bruges.`} Kontoret kan se {file ? 'videoen' : 'beskrivelsen'} nu.
        </p>
        <button type="button" style={bigBtn} onClick={onScanAgain}><QrCode size={20} color="#fff" aria-hidden /> Scan næste</button>
      </div>
    );
  }
  return (
    <div style={{ color: '#fff' }} data-testid="gear-fault">
      <GearHead item={item} />

      <span style={label}>Vis, hvad der er galt</span>
      <VideoClip file={file} onChange={setFile} />

      <label style={label} htmlFor="gf-text">Skriv det kort{file && <span style={{ fontWeight: 500, color: '#cbd5e1' }}> (kan springes over)</span>}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => setText((t) => (t.includes(q) ? t : t.trim() ? `${t.trim()}. ${q}` : q))}
            style={{ minHeight: 44, padding: '0 14px', borderRadius: 22, border: '1px solid #475569', background: '#1e293b', color: '#fff', font: 'inherit', fontSize: 15, cursor: 'pointer' }}>{q}</button>
        ))}
      </div>
      <textarea id="gf-text" rows={2} value={text} onChange={(e) => setText(e.target.value)} style={{ ...field, resize: 'vertical' }} />

      {!reporter && (<>
        <label style={label} htmlFor="gf-name">Dit navn</label>
        <input id="gf-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" style={field} />
      </>)}

      <div style={{ display: 'grid', gap: 8, marginTop: 20 }}>
        <Switch on={aside} onChange={setAside} icon={PackageX} title="Læg den fra som defekt"
          sub={aside ? 'Den tages ud af drift, til den er lavet' : 'Den kan stadig bruges'} />
        <Switch on={urgent} onChange={setUrgent} icon={AlertTriangle} title="Haster" sub="Giver også besked til Thomas nu" />
      </div>

      {err && <p role="alert" style={{ margin: '12px 0 0', borderRadius: 12, padding: '10px 14px', background: '#991b1b', fontSize: 15, fontWeight: 600 }}>{err}</p>}
      <button type="button" onClick={() => void send()} disabled={busy} data-testid="fault-send" style={{ ...bigBtn, marginTop: 14, opacity: busy ? 0.7 : 1 }}>
        <Send size={20} color="#fff" aria-hidden /> {step === 'video' ? 'Sender videoen …' : step === 'saving' ? 'Gemmer …' : 'Meld fejlen'}
      </button>
    </div>
  );
}

function Switch({ on, onChange, icon: Icon, title, sub }: { on: boolean; onChange: (v: boolean) => void; icon: typeof PackageX; title: string; sub: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      style={{ ...box, padding: '12px 14px', width: '100%', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', color: '#fff', textAlign: 'left', font: 'inherit' }}>
      <Icon size={24} color="#fff" aria-hidden />
      <span style={{ flex: 1 }}><strong style={{ display: 'block', fontSize: 16 }}>{title}</strong><span style={{ fontSize: 14, color: '#cbd5e1' }}>{sub}</span></span>
      <span aria-hidden style={{ width: 48, height: 28, flex: 'none', borderRadius: 14, background: on ? '#ea580c' : '#475569', padding: 3, boxSizing: 'border-box' }}>
        <span style={{ display: 'block', width: 22, height: 22, borderRadius: 11, background: '#fff', transform: on ? 'translateX(20px)' : 'none', transition: 'transform .15s' }} />
      </span>
    </button>
  );
}
