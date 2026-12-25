import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, QrCode, Tag } from "lucide-react";
import QrScanner from "@/components/gearqr/QrScanner";
import GearFault, { GearHead } from "@/components/gearqr/GearFault";
import GearLog from "@/components/GearLog";
import { useSsoName } from "@/components/gearqr/useSsoName";
import { fetchGearByQr, type GearQrItem } from "@/lib/gearQr";

const LAGER = "https://eventday.dk/admin/produktion/lager";

/** /scan = scanneren · /q/:code = det scannede: meld fejl eller se loggen (også målet for label og NFC-tag). */
export default function GearScan() {
  const { code: raw } = useParams();
  const code = raw?.toUpperCase();
  const [params, setParams] = useSearchParams();
  const log = params.get("vis") === "log";
  const nav = useNavigate();
  const name = useSsoName();
  const [item, setItem] = useState<GearQrItem | null>(null);
  useEffect(() => { document.title = code ? "GEAR · Meld fejl" : "GEAR · Scan"; }, [code]);
  useEffect(() => {
    setItem(null);
    if (!code) return;
    let alive = true;
    fetchGearByQr(code).then((g) => {
      if (!alive) return;
      // En reolplads har ingen fejl at melde: vis, hvad der står på den, i Lager
      if (g?.kind === "slot") { const [, level, pos] = code.split("-"); window.location.replace(`${LAGER}?reol=${g.item_id}&plads=${level}-${pos}`); return; }
      setItem(g);
    }, () => {});
    return () => { alive = false; };
  }, [code]);

  return (
    <div className="min-h-screen px-4 py-6">
      <div className="max-w-lg mx-auto space-y-5">
        <header className="flex items-center gap-3">
          <button onClick={() => nav("/")} className="mk-btn is-icon" aria-label="Til forsiden"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="text-2xl font-bold flex-1">{code ? (log ? "Fejl og brug" : "Meld fejl") : "Scan gear"}</h1>
          {code && <button onClick={() => nav("/scan")} className="mk-btn"><QrCode className="w-5 h-5" /> Scan</button>}
        </header>
        {!code && (<>
          <p className="text-white/80">Scan gear, en tablet, en palle eller en boks for at melde en fejl eller se dens historik.</p>
          <QrScanner onCode={(c) => nav(`/q/${c}`)} />
        </>)}
        {code?.startsWith("L") && <p className="rounded-2xl bg-white/5 border border-white/15 p-4">Koden hører til et punkt på en pakkeliste. Åbn dagens opgave i MY, og scan den igen.</p>}
        {code && !code.startsWith("L") && (<>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/10" role="group" aria-label="Vis">
            <button className={`mk-seg${log ? "" : " is-on"}`} aria-pressed={!log} onClick={() => setParams({}, { replace: true })}>Meld fejl</button>
            <button className={`mk-seg${log ? " is-on" : ""}`} aria-pressed={log} onClick={() => setParams({ vis: "log" }, { replace: true })}>Fejl og brug</button>
          </div>
          {log ? (<>{item && <GearHead item={item} />}<GearLog code={code} /></>) : <GearFault code={code} reporter={name ?? ""} onScanAgain={() => nav("/scan")} />}
          {item && (item.kind === "pallet" || item.kind === "item") && (
            <a className="mk-btn w-full" href={`${LAGER}${item.kind === "pallet" ? `?scan=${code}` : ""}`}><ExternalLink className="w-5 h-5" /> Se indholdet i Lager</a>
          )}
          {item && <button className="mk-btn w-full" onClick={() => nav(`/maerk?enhed=${code}`)}><Tag className="w-5 h-5" /> Sæt ny QR eller NFC på</button>}
        </>)}
      </div>
    </div>
  );
}
