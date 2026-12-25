import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Database, Image as ImageIcon, Printer, Search } from "lucide-react";
import { listGearQr, listItemsToTag } from "@/lib/gearApi";
import type { GearQrItem } from "@/lib/gearQr";
import { TAPES, download, drawLabel, labelsCsv, labelsPdf, saveTape, savedTape, shareLabels, type TapeMm } from "@/lib/qrLabels";

const GROUPS = { gear: "Gear", box: "Bokse i sæt", tablet: "Tablets", pallet: "Paller og bokse", slot: "Reolpladser", item: "Løse enheder" } as const;
const PLACES = { Øst: "Lager Øst", Vest: "Lager Vest", alle: "Alle lagre" } as const;
type Kind = keyof typeof GROUPS;

/** /labels: vælg gear → print QR-labels på Brother P-touch. ?kode=<kode> forvælger ét stykke gear. */
export default function QrLabels() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = (params.get("slags") as Kind) in GROUPS ? (params.get("slags") as Kind) : "gear";
  const act = params.get("aktivitet") || "";
  const place = (params.get("lager") as keyof typeof PLACES) in PLACES ? (params.get("lager") as keyof typeof PLACES) : "Øst"; // testen er på Sjælland
  const search = params.get("q") || "";
  const listId = params.get("liste"); // punkterne på en pakkeliste i CHECK
  const [all, setAll] = useState<GearQrItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(params.get("kode") ? [params.get("kode")!] : []));
  const [tape, setTape] = useState<TapeMm>(savedTape);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setFailed(false);
    (listId ? listItemsToTag(listId) : listGearQr()).then((rows) => setAll(listId ? rows : rows.sort((a, b) =>
      (a.activity_name || "").localeCompare(b.activity_name || "", "da") || a.label.localeCompare(b.label, "da", { numeric: true }))),
    () => setFailed(true));
  };
  useEffect(() => {
    document.title = "GEAR · QR-labels";
    load();
  }, []);

  const setParam = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("kode");
    for (const [k, v] of Object.entries(changes)) v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };

  const ofKind = useMemo(() => (all ?? []).filter((i) => listId || (i.kind === kind && (place === "alle" || !i.location || i.location === place))), [all, kind, place, listId]);
  const acts = useMemo(() => [...new Set(ofKind.map((i) => i.activity_name || ""))].filter(Boolean), [ofKind]);
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return ofKind.filter((i) => (!act || i.activity_name === act) && (!s || `${i.label} ${i.qr_code}`.toLowerCase().includes(s)));
  }, [ofKind, act, search]);
  const chosen = useMemo(() => (all ?? []).filter((i) => picked.has(i.qr_code)), [all, picked]);
  const sample = chosen[0] ?? shown[0];
  const preview = useMemo(() => (sample ? drawLabel(sample, tape).toDataURL() : ""), [sample, tape]);
  const allShown = shown.length > 0 && shown.every((i) => picked.has(i.qr_code));

  const toggle = (codes: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const c of codes) on ? next.add(c) : next.delete(c);
      return next;
    });

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Labels kunne ikke laves. Prøv igen.");
    } finally {
      setBusy(false);
    }
  };
  const pdf = () => run(async () => download(await labelsPdf(chosen, tape), `QR-labels ${tape} mm.pdf`));
  const images = () => run(() => shareLabels(chosen, tape));

  return (
    <div className="min-h-screen px-4 md:px-8 py-6 pb-16">
      <div className="max-w-5xl mx-auto space-y-5">
        <header className="flex items-center gap-3">
          <button onClick={() => nav("/")} className="back-btn"><ArrowLeft className="w-4 h-4" /> Forside</button>
          <h1 className="text-2xl font-bold">QR-labels</h1>
        </header>

        <section className="panel space-y-4 md:sticky md:top-3 z-10" style={{ background: "#141414" }}>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tapebredde">
            <span className="text-sm text-white/70 mr-1">Tape</span>
            {TAPES.map((t) => (
              <button key={t.mm} aria-pressed={tape === t.mm} className={tape === t.mm ? "primary-btn" : "ghost-btn"} style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}
                onClick={() => { setTape(t.mm); saveTape(t.mm); }}>
                {t.mm} mm
              </button>
            ))}
          </div>
          {preview && (
            <div className="rounded-xl bg-white/10 p-4 flex justify-center">
              <img src={preview} alt={`Label til ${sample!.label}`} className="max-w-full rounded-sm" style={{ maxHeight: 96 }} />
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <button className="primary-btn" style={{ minHeight: 48 }} disabled={busy || !chosen.length} onClick={pdf}>
              <Printer className="w-4 h-4" /> {busy ? "Laver labels …" : `PDF til print (${chosen.length})`}
            </button>
            <button className="ghost-btn" style={{ minHeight: 48 }} disabled={busy || !chosen.length || chosen.length > 20} onClick={images}>
              <ImageIcon className="w-4 h-4" /> Billeder til app
            </button>
            <button className="ghost-btn" style={{ minHeight: 48 }} disabled={busy || !chosen.length} onClick={() => download(labelsCsv(chosen), "QR-labels.csv")}>
              <Database className="w-4 h-4" /> P-touch Editor
            </button>
          </div>
          <details className="text-sm text-white/70">
            <summary className="cursor-pointer text-white">Hvilken skal jeg vælge?</summary>
            <ul className="mt-2 space-y-1.5 list-disc pl-5">
              <li><strong className="text-white">PDF til print:</strong> P-touch koblet til computeren. Vælg printeren, samme tapebredde og «Faktisk størrelse» (100 %).</li>
              <li><strong className="text-white">Billeder til app:</strong> P-touch med Bluetooth. Del labelen til Brothers app på telefonen. Højst 20 ad gangen.</li>
              <li><strong className="text-white">P-touch Editor:</strong> liste til jeres egen skabelon. Vælg Filer, Database, Forbind, og brug feltet «Link» som QR-kode.</li>
            </ul>
          </details>
        </section>

        {!listId && <div className="flex flex-wrap gap-2" role="group" aria-label="Slags">
          {(Object.keys(GROUPS) as Kind[]).map((k) => (
            <button key={k} aria-pressed={kind === k} className={kind === k ? "primary-btn" : "ghost-btn"} onClick={() => setParam({ slags: k === "gear" ? "" : k, aktivitet: "" })}>{GROUPS[k]}</button>
          ))}
        </div>}
        <div className="flex flex-wrap gap-2">
          {!listId && <select className="input" style={{ width: "auto", minWidth: 140 }} aria-label="Lager" value={place} onChange={(e) => setParam({ lager: e.target.value === "Øst" ? "" : e.target.value, aktivitet: "" })}>
            {Object.entries(PLACES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>}
          {acts.length > 1 && (
            <select className="input" style={{ width: "auto", minWidth: 180 }} aria-label="Aktivitet" value={act} onChange={(e) => setParam({ aktivitet: e.target.value })}>
              <option value="">Alle aktiviteter</option>
              {acts.map((a) => <option key={a}>{a}</option>)}
            </select>
          )}
          <label className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-white absolute left-3 top-3" />
            <input className="input" style={{ paddingLeft: 36 }} placeholder="Søg navn eller kode" value={search} onChange={(e) => setParam({ q: e.target.value })} />
          </label>
          <button className="ghost-btn" disabled={!shown.length} onClick={() => toggle(shown.map((i) => i.qr_code), !allShown)}>
            {allShown ? "Fravælg viste" : `Vælg viste (${shown.length})`}
          </button>
          {picked.size > 0 && <button className="ghost-btn" onClick={() => setPicked(new Set())}>Ryd valg</button>}
        </div>

        {failed ? (
          <div className="panel text-center text-red-300">Kunne ikke hente gear. <button className="underline" onClick={load}>Prøv igen</button></div>
        ) : !all ? (
          <div className="text-center text-white/60 py-10" role="status">Henter …</div>
        ) : !shown.length ? (
          <div className="text-center text-white/60 py-10">Ingen gear passer til søgningen.</div>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((i) => (
              <li key={i.qr_code}>
                <label className={`flex items-center gap-3 rounded-xl border p-3 min-h-[60px] cursor-pointer ${picked.has(i.qr_code) ? "border-teamb-orange bg-teamb-orange/10" : "border-white/10 bg-white/5"}`}>
                  <input type="checkbox" className="w-5 h-5 shrink-0" style={{ accentColor: "#ff6600" }} checked={picked.has(i.qr_code)} onChange={(e) => toggle([i.qr_code], e.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold truncate">{i.label}</span>
                    <span className="block text-xs text-white/60">{[i.activity_name, i.location].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="font-mono text-xs text-white/70">{i.qr_code}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
