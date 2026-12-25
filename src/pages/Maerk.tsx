import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, List, Nfc, Printer, QrCode, Search, SkipForward } from "lucide-react";
import QrScanner from "@/components/gearqr/QrScanner";
import { GearHead } from "@/components/gearqr/GearFault";
import { useSsoName } from "@/components/gearqr/useSsoName";
import { listGearQr, listGearTags, listItemsToTag, saveGearTag, type GearTag } from "@/lib/gearApi";
import { qrLink, type GearQrItem } from "@/lib/gearQr";
import { nfcAllowed, nfcSupport, writeNfc } from "@/lib/nfc";
import { savedTape, shareLabels } from "@/lib/qrLabels";

/**
 * /maerk — lille mobil-wizard: sæt QR-label og/eller NFC-tag på alt gear og hele lageret, én enhed ad gangen.
 * QR: labelen sættes på og scannes, så vi ved, den sidder på det rigtige. NFC: tagget skrives med telefonen.
 * ?liste=<id> = punkterne på en pakkeliste i CHECK (knappen «Mærk med QR eller NFC» dér).
 * Hvad der er mærket, gemmes i gear_tags, så man kan fortsætte en anden dag eller på en anden telefon.
 */
const KINDS = [["gear", "Gear"], ["box", "Bokse i sæt"], ["tablet", "Tablets"], ["pallet", "Paller og bokse"], ["slot", "Reolpladser"], ["item", "Løse enheder"]] as const;
const WITH = [["qr", "QR"], ["nfc", "NFC"], ["begge", "Begge"]] as const;
type TagKind = "qr" | "nfc";
const kindsOf = (med: string): TagKind[] => (med === "begge" ? ["nfc", "qr"] : med === "nfc" ? ["nfc"] : ["qr"]);

export default function Maerk() {
  const nav = useNavigate();
  const name = useSsoName();
  const [params, setParams] = useSearchParams();
  const kind = params.get("hvad") || "gear";
  const place = params.get("lager") || "Øst";
  const act = params.get("aktivitet") || "";
  const med = params.get("med") || "qr";
  const unitCode = params.get("enhed");
  const listId = params.get("liste");
  const list = params.get("vis") === "liste";
  const [items, setItems] = useState<GearQrItem[] | null>(null);
  const [tags, setTags] = useState<Map<string, GearTag>>(new Map());
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([listId ? listItemsToTag(listId) : listGearQr(), listGearTags()]).then(([g, t]) => {
      setItems(listId ? g : g.sort((a, b) => (a.activity_name || "").localeCompare(b.activity_name || "", "da") || a.label.localeCompare(b.label, "da", { numeric: true })));
      setTags(new Map(t.map((x) => [x.code, x])));
    }, () => setFailed(true));
  }, [listId]);
  useEffect(() => { document.title = "GEAR · Mærk gear"; load(); }, [load]);

  const go = (changes: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace });
    window.scrollTo(0, 0);
  };
  const missing = useCallback((i: GearQrItem) => kindsOf(med).filter((k) => !tags.get(i.qr_code)?.[`${k}_at`]), [med, tags]);
  const here = useMemo(() => (items ?? []).filter((i) => !i.location || i.location === place), [items, place]);
  const ofKind = useMemo(() => (listId ? here : here.filter((i) => i.kind === kind)), [here, kind, listId]);
  const queue = useMemo(() => ofKind.filter((i) => !act || i.activity_name === act), [ofKind, act]);
  const unit = unitCode ? items?.find((i) => i.qr_code === unitCode) : undefined;
  const left = queue.filter((i) => missing(i).length);

  const mark = async (i: GearQrItem, k: TagKind) => {
    const at = new Date().toISOString();
    setTags((m) => new Map(m).set(i.qr_code, { code: i.qr_code, qr_at: null, nfc_at: null, ...m.get(i.qr_code), [`${k}_at`]: at }));
    try { await saveGearTag(i.qr_code, k, name || null); } catch { toast.error(`${i.label} blev ikke gemt som mærket. Tjek nettet.`); }
  };
  /** Næste enhed på listen, der mangler; efter den sidste vises «færdig». */
  const next = (from: string) => {
    const at = queue.findIndex((i) => i.qr_code === from);
    const n = [...queue.slice(at + 1), ...queue.slice(0, Math.max(at, 0))].find((i) => i.qr_code !== from && missing(i).length);
    go({ enhed: n?.qr_code ?? null, slut: n ? null : "1" }, true);
  };

  const head = (title: string, back: () => void) => (
    <header className="flex items-center gap-3 mb-5">
      <button onClick={back} className="mk-btn is-icon" aria-label="Tilbage"><ArrowLeft className="w-5 h-5" /></button>
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  );
  const page = (children: React.ReactNode) => <div className="min-h-screen px-4 py-6 pb-12"><div className="max-w-lg mx-auto text-base">{children}</div></div>;

  if (failed) return page(<>{head("Mærk gear", () => nav("/"))}<p className="mb-4">Listen kunne ikke hentes. Tjek nettet.</p><button className="mk-btn is-main w-full" onClick={load}>Prøv igen</button></>);
  if (!items) return page(<>{head("Mærk gear", () => nav("/"))}<p role="status">Henter …</p></>);

  if (list) {
    return page(<>{head("Vælg enhed", () => go({ vis: null }))}<UnitList items={queue} tags={tags} onPick={(c) => go({ vis: null, slut: null, enhed: c })} /></>);
  }

  if (unit) {
    const done = queue.length - left.length;
    return page(<>
      {head(queue.some((i) => i === unit) ? `${done} af ${queue.length} er mærket` : "Mærk", () => go({ enhed: null, slut: null }))}
      <UnitStep key={unit.qr_code} item={unit} items={items} steps={missing(unit).length ? missing(unit) : kindsOf(med)} onMark={(k) => void mark(unit, k)} onNext={() => next(unit.qr_code)} onJump={(c) => go({ enhed: c })} />
      <div className="grid grid-cols-2 gap-2 mt-3">
        <button className="mk-btn" onClick={() => next(unit.qr_code)}><SkipForward className="w-5 h-5" /> Spring over</button>
        <button className="mk-btn" onClick={() => go({ vis: "liste" })}><Search className="w-5 h-5" /> Find enhed</button>
      </div>
    </>);
  }

  if (params.get("slut")) {
    return page(<div className="text-center pt-16">
      <span className="mk-pop inline-grid place-items-center w-24 h-24 rounded-full bg-emerald-700 mb-5"><Check className="w-12 h-12" aria-hidden /></span>
      <h1 className="text-2xl font-bold">{left.length ? `${left.length} mangler stadig` : "Alle er mærket"}</h1>
      <p className="text-white/80 mt-2 mb-8">{listId ? queue[0]?.activity_name : `${KINDS.find(([k]) => k === kind)?.[1]}${act ? ` · ${act}` : ""} · Lager ${place}`}</p>
      <button className="mk-btn is-main w-full" onClick={() => go({ slut: null })}>Vælg de næste</button>
    </div>);
  }

  const acts = [...new Set(ofKind.map((i) => i.activity_name || ""))].filter(Boolean);
  return page(<>
    {head("Mærk gear", () => nav("/"))}
    <h2 className="text-lg font-bold mb-2">Hvad sætter du på?</h2>
    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/10" role="group" aria-label="Mærkning">
      {WITH.map(([k, l]) => <button key={k} className={`mk-seg${med === k ? " is-on" : ""}`} aria-pressed={med === k} data-testid={`med-${k}`} onClick={() => go({ med: k === "qr" ? null : k }, true)}>{l}</button>)}
    </div>
    {med !== "qr" && nfcSupport() === "no" && (
      <p className="mt-2 rounded-2xl bg-white/5 border border-white/15 p-3">Tags skrives med Chrome på en Android-telefon med NFC. Når de først er skrevet, kan iPhone også læse dem.</p>
    )}
    {listId ? <p className="mt-7 text-lg font-bold">{queue[0]?.activity_name ?? "Pakkeliste"}: {queue.length - left.length} af {queue.length} er mærket</p> : (<>
    <h2 className="text-lg font-bold mt-7 mb-2">Hvor?</h2>
    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/10" role="group" aria-label="Lager">
      {["Øst", "Vest"].map((p) => <button key={p} className={`mk-seg${place === p ? " is-on" : ""}`} aria-pressed={place === p} onClick={() => go({ lager: p === "Øst" ? null : p, aktivitet: null }, true)}>Lager {p}</button>)}
    </div>
    <h2 className="text-lg font-bold mt-7 mb-2">Hvilke?</h2>
    <div className="space-y-2">
      {KINDS.map(([k, l]) => {
        const all = here.filter((i) => i.kind === k);
        if (!all.length) return null;
        const ok = all.filter((i) => !missing(i).length).length;
        return (
          <button key={k} className="mk-pick" aria-pressed={kind === k} data-testid={`hvad-${k}`} onClick={() => go({ hvad: k === "gear" ? null : k, aktivitet: null }, true)}>
            <strong className="flex-1">{l}</strong><span className="text-white/80 tabular-nums">{ok} af {all.length}</span>
          </button>
        );
      })}
    </div>
    </>)}
    {!listId && acts.length > 1 && (
      <label className="block mt-4"><span className="block font-bold mb-1">Aktivitet</span>
        <select className="input" style={{ fontSize: 16, minHeight: 52 }} value={act} onChange={(e) => go({ aktivitet: e.target.value || null }, true)}>
          <option value="">Alle aktiviteter</option>
          {acts.map((a) => <option key={a}>{a}</option>)}
        </select>
      </label>
    )}
    <button className="mk-btn is-main w-full mt-6" data-testid="maerk-start" disabled={!left.length} onClick={() => go({ enhed: left[0].qr_code, slut: null })}>
      {left.length ? `Start med ${left[0].label}` : queue.length ? "Alle er mærket" : "Ingen enheder her"}
    </button>
    <button className="mk-btn w-full mt-2" disabled={!queue.length} onClick={() => go({ vis: "liste" })}><List className="w-5 h-5" /> Vælg selv fra listen</button>
    {med !== "nfc" && <Link className="mk-btn w-full mt-2" to={listId ? `/labels?liste=${listId}` : `/labels?${new URLSearchParams({ slags: kind, ...(place === "Øst" ? {} : { lager: place }), ...(act ? { aktivitet: act } : {}) })}`}><Printer className="w-5 h-5" /> Print labels til dem alle</Link>}
  </>);
}

/** Én enhed: først NFC (hvis valgt), så QR. Går selv videre, når alt sidder på. */
function UnitStep({ item, items, steps, onMark, onNext, onJump }: { item: GearQrItem; items: GearQrItem[]; steps: TagKind[]; onMark: (k: TagKind) => void; onNext: () => void; onJump: (code: string) => void }) {
  const [todo] = useState(steps); // listen ændrer sig, når et trin er gemt; rækkefølgen her skal ligge fast
  const [at, setAt] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const step = todo[at];
  const done = (k: TagKind) => { navigator.vibrate?.([60, 40, 60]); onMark(k); setAt((n) => n + 1); };
  useEffect(() => {
    if (step) return;
    const t = window.setTimeout(onNext, 1300);
    return () => window.clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <GearHead item={item} />
      {todo.length > 1 && step && <p className="font-bold">Trin {at + 1} af {todo.length}: {step === "nfc" ? "NFC-tag" : "QR-label"}</p>}
      {!step && (
        <div className="rounded-3xl bg-emerald-900 text-center py-10 px-4" role="status" data-testid="maerk-ok">
          <span className="mk-pop inline-grid place-items-center w-20 h-20 rounded-full bg-emerald-700 mb-3"><Check className="w-10 h-10" aria-hidden /></span>
          <p className="text-xl font-bold">{item.label} er mærket</p>
        </div>
      )}
      {step === "nfc" && <NfcWrite key={item.qr_code} code={item.qr_code} onDone={() => done("nfc")} />}
      {step === "qr" && (<>
        <p>Sæt labelen på, og scan den, så vi ved, den sidder på det rigtige.</p>
        <QrScanner nfc={false} onCode={(c) => { if (c === item.qr_code) done("qr"); else setWrong(c); }} />
        {wrong && (
          <div className="rounded-2xl bg-red-900 p-4 space-y-3" role="alert" data-testid="maerk-wrong">
            <p className="font-bold">Det er labelen til {items.find((i) => i.qr_code === wrong)?.label ?? wrong}.</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="mk-btn" onClick={() => setWrong(null)}>Scan igen</button>
              <button className="mk-btn" onClick={() => onJump(wrong)}>Gå til den</button>
            </div>
          </div>
        )}
        <button className="mk-btn w-full" onClick={() => shareLabels([item], savedTape()).catch((e: Error) => { if (e.name !== "AbortError") toast.error("Labelen kunne ikke laves"); })}><Printer className="w-5 h-5" /> Print labelen nu</button>
      </>)}
    </div>
  );
}

function NfcWrite({ code, onDone }: { code: string; onDone: () => void }) {
  const support = nfcSupport();
  const [state, setState] = useState<"ask" | "ready" | "used" | "error">("ask");
  const [run, setRun] = useState<{ n: number; overwrite: boolean } | null>(null);
  useEffect(() => { if (support === "yes") void nfcAllowed().then((ok) => { if (ok) setRun({ n: 0, overwrite: false }); }); }, [support]);
  useEffect(() => {
    if (!run) return;
    const stop = new AbortController();
    let timer = 0;
    const began = Date.now();
    const write = () => {
      setState("ready");
      writeNfc(qrLink(code), run.overwrite, stop.signal).then(() => { if (!stop.signal.aborted) onDone(); }, (e: Error) => {
        if (stop.signal.aborted) return;
        // Det forrige tag ligger måske stadig mod telefonen: vent på, at den flyttes
        if (e.name === "NotAllowedError" && !run.overwrite && Date.now() - began < 5000) { timer = window.setTimeout(write, 900); return; }
        setState(e.name === "NotAllowedError" ? "used" : "error");
      });
    };
    write();
    return () => { stop.abort(); window.clearTimeout(timer); };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const again = (overwrite: boolean) => setRun((r) => ({ n: (r?.n ?? 0) + 1, overwrite }));

  if (support !== "yes") {
    return (
      <div className="rounded-3xl bg-[#1c1c1c] p-5 space-y-3" data-testid="nfc-manual">
        <Nfc className="w-12 h-12" aria-hidden />
        <p className="text-lg font-bold">Den her telefon kan ikke skrive tags fra browseren</p>
        <p>Åbn siden i Chrome på en Android-telefon med NFC. Eller kopiér linket, og skriv det på tagget med en NFC-app.</p>
        <button className="mk-btn w-full" onClick={() => navigator.clipboard.writeText(qrLink(code)).then(() => toast.success("Linket er kopieret"), () => toast.error("Kunne ikke kopiere"))}><Copy className="w-5 h-5" /> Kopiér linket</button>
        <button className="mk-btn is-main w-full" data-testid="nfc-manual-ok" onClick={onDone}><Check className="w-5 h-5" /> Tagget er skrevet og sidder på</button>
      </div>
    );
  }
  return (
    <div className="rounded-3xl bg-[#1c1c1c] text-center p-6 space-y-3" role="status" data-testid={`nfc-${state}`}>
      <Nfc className="w-16 h-16 mx-auto" aria-hidden />
      {state === "ask" && (<><p className="text-lg font-bold">Telefonen skal have lov til at bruge NFC</p><button className="mk-btn is-main w-full" onClick={() => again(false)}>Slå NFC til</button></>)}
      {state === "ready" && (<><p className="text-xl font-bold">Hold telefonen mod et nyt tag</p><p>Hold den stille, til den vibrerer. Sæt så tagget på.</p></>)}
      {state === "used" && (<><p className="text-lg font-bold">Der er allerede noget på tagget</p><p>Tag et nyt tag, eller skriv oven i det gamle.</p>
        <button className="mk-btn is-main w-full" onClick={() => again(false)}>Prøv et nyt tag</button><button className="mk-btn w-full" onClick={() => again(true)}>Skriv oven i</button></>)}
      {state === "error" && (<><p className="text-lg font-bold">Tagget blev ikke skrevet</p><p>Tjek, at NFC er slået til i telefonens indstillinger, og hold telefonen stille mod tagget.</p><button className="mk-btn is-main w-full" onClick={() => again(false)}>Prøv igen</button></>)}
    </div>
  );
}

function UnitList({ items, tags, onPick }: { items: GearQrItem[]; tags: Map<string, GearTag>; onPick: (code: string) => void }) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => `${i.label} ${i.qr_code}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (<>
    <label className="relative block mb-3">
      <Search className="w-5 h-5 absolute left-4 top-4" aria-hidden />
      <input className="input" style={{ paddingLeft: 46, minHeight: 52, fontSize: 16 }} placeholder="Søg navn eller kode" value={q} onChange={(e) => setQ(e.target.value)} />
    </label>
    <ul className="space-y-2">
      {shown.map((i) => {
        const t = tags.get(i.qr_code);
        return (
          <li key={i.qr_code}><button className="mk-pick" onClick={() => onPick(i.qr_code)}>
            <span className="flex-1 min-w-0"><strong className="block">{i.label}</strong><span className="text-sm text-white/80">{i.activity_name}</span></span>
            {t?.qr_at && <span className="flex items-center gap-1 text-sm font-bold"><QrCode className="w-4 h-4" aria-hidden /> QR</span>}
            {t?.nfc_at && <span className="flex items-center gap-1 text-sm font-bold"><Nfc className="w-4 h-4" aria-hidden /> NFC</span>}
          </button></li>
        );
      })}
    </ul>
    {!shown.length && <p className="text-white/80">Ingen enheder passer til søgningen.</p>}
  </>);
}
