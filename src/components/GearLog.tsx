import { useEffect, useState } from "react";
import { fetchGearLog, type GearLogData } from "@/lib/gearApi";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" }) : "");
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" }) : "");

export function FaultMediaView({ url, type }: { url: string; type: string | null }) {
  return type === "image"
    ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Billede af fejlen" loading="lazy" className="w-full max-h-80 object-contain rounded-xl bg-black" /></a>
    : <video src={url} controls playsInline preload="metadata" className="w-full max-h-80 rounded-xl bg-black" />;
}

/** Gearets historik: alle fejl med video, og hvilke opgaver det har været med på. */
export default function GearLog({ code, reload }: { code: string; reload?: number }) {
  const [log, setLog] = useState<GearLogData | null | "error">(null);
  useEffect(() => {
    let alive = true;
    setLog(null);
    fetchGearLog(code).then((d) => alive && setLog(d ?? { faults: [], uses: [] }), () => alive && setLog("error"));
    return () => { alive = false; };
  }, [code, reload]);

  if (log === "error") return <p className="text-white/80">Loggen kunne ikke hentes. Tjek nettet, og åbn siden igen.</p>;
  if (!log) return <p className="text-white/80" role="status">Henter loggen …</p>;
  return (
    <div className="space-y-8 text-base" data-testid="gear-log">
      <section>
        <h2 className="text-lg font-bold mb-3">Fejl ({log.faults.length})</h2>
        {!log.faults.length && <p className="text-white/80">Der er aldrig meldt fejl på det her gear.</p>}
        <ul className="space-y-3">
          {log.faults.map((f) => (
            <li key={f.id} className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <strong className="text-base">{f.text}</strong>
                <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold text-white ${f.status === "resolved" ? "bg-emerald-800" : "bg-red-800"}`}>{f.status === "resolved" ? "Lavet" : f.put_aside ? "Lagt fra" : "Åben"}</span>
              </div>
              <p className="text-sm text-white/80">
                {[`${day(f.at)} kl. ${time(f.at)}`, f.by, f.event_id && `Event-ID ${String(f.event_id).padStart(4, "0")}`].filter(Boolean).join(" · ")}
                {f.resolved_at && <> · lavet {day(f.resolved_at)}{f.note ? `: ${f.note}` : ""}</>}
              </p>
              {f.media.map((m) => <FaultMediaView key={m.url} {...m} />)}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-bold mb-3">Brugt på {log.uses.length} {log.uses.length === 1 ? "opgave" : "opgaver"}</h2>
        {log.uses.length > 0 && (
          <ul className="rounded-2xl bg-white/5 border border-white/15 divide-y divide-white/10">
            {log.uses.map((u) => (
              <li key={u.job_id} className="px-4 py-3">
                <strong>{day(u.date)}</strong> {[u.event_id && `Event-ID ${String(u.event_id).padStart(4, "0")}`, u.customer, u.city].filter(Boolean).join(" · ")}
                <div className="text-sm text-white/80">
                  {u.out_at ? `Ud kl. ${time(u.out_at)}${u.out_by ? ` (${u.out_by})` : ""}` : "Valgt i EventDay, ikke scannet"}
                  {u.home_at && ` · hjem kl. ${time(u.home_at)}${u.home_by ? ` (${u.home_by})` : ""}`}
                  {u.faulty && " · fejl meldt på opgaven"}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
