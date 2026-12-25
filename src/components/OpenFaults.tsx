import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { listOpenFaults, resolveFault, type OpenFault } from "@/lib/gearApi";
import { FaultMediaView } from "@/components/GearLog";

/** Alt gear med en åben fejl: se videoen, og meld det lavet. Samme liste som morgenbriefen. */
export default function OpenFaults({ onFixed }: { onFixed: () => void }) {
  const [rows, setRows] = useState<OpenFault[] | null>(null);
  const [fixing, setFixing] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => listOpenFaults().then(setRows, () => setRows([])), []);
  useEffect(() => { void load(); }, [load]);
  if (!rows?.length) return null;

  const fix = async (f: OpenFault) => {
    try {
      await resolveFault(f.id, note);
      toast.success(`${f.title} er lavet${f.put_aside ? " og i drift igen" : ""}`);
      setFixing(""); setNote("");
      await load();
      onFixed();
    } catch { toast.error("Kunne ikke gemmes. Prøv igen."); }
  };
  return (
    <section className="mb-10" data-testid="open-faults">
      <h2 className="text-xl font-bold mb-1">Meldt fra opgaverne ({rows.length})</h2>
      <p className="text-white/80 mb-4">Når du trykker «Lavet», er gearet i drift igen, og opgaven i TODO lukkes.</p>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">
        {rows.map((f) => (
          <li key={f.id} className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-3">
            <div>
              <Link to={`/q/${f.qr_code}?vis=log`} className="text-lg font-bold underline underline-offset-4 decoration-white/40">{f.title}</Link>
              <p>{f.description}</p>
              <p className="text-sm text-white/80">{[f.put_aside ? "Lagt fra" : "Bruges stadig", f.reporter_name, new Date(f.reported_at).toLocaleDateString("da-DK", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")}</p>
            </div>
            {f.gear_issue_attachments.map((m) => <FaultMediaView key={m.url} url={m.url} type={m.name} />)}
            {fixing === f.id ? (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void fix(f); }}>
                <input className="input" style={{ fontSize: 16, minHeight: 48 }} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hvad blev der gjort? (kan springes over)" aria-label="Hvad blev der gjort?" />
                <div className="flex gap-2">
                  <button type="submit" className="mk-btn is-main flex-1">Gem som lavet</button>
                  <button type="button" className="mk-btn" onClick={() => setFixing("")}>Fortryd</button>
                </div>
              </form>
            ) : (
              <button type="button" className="mk-btn w-full" onClick={() => { setFixing(f.id); setNote(""); }}><Check className="w-5 h-5" aria-hidden /> Lavet</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
