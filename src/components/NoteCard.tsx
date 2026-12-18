import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Wrench, ShoppingCart, ChevronDown, ChevronRight, Save } from "lucide-react";
import {
  getServiceNote,
  getShoppingNote,
  upsertServiceNote,
  upsertShoppingNote,
} from "@/lib/gearApi";
import { showLoadError } from "@/lib/loadError";

// Noter pr. aktivitet, knyttet til activitySlug:
// service = hvor/hvordan gearet serviceres; shopping = hvad der skal købes ind (fra FLOW).
const KINDS = {
  service: {
    title: "Service",
    noun: "service-note",
    Icon: Wrench,
    empty: "Hvor serviceres gearet? Tilføj en note",
    placeholder: "Fx: Segways serviceres hos … / kontaktperson / interval",
    minH: "min-h-[96px]",
    load: getServiceNote,
    save: upsertServiceNote,
  },
  shopping: {
    title: "Indkøb",
    noun: "indkøbsnote",
    Icon: ShoppingCart,
    empty: "Hvad skal købes ind? Batterier, reservedele, reparatør …",
    placeholder: "Fx: Batteri til displays (link), reparatør, kontaktperson …",
    minH: "min-h-[140px]",
    load: getShoppingNote,
    save: upsertShoppingNote,
  },
} as const;

export default function NoteCard({
  kind,
  activitySlug,
}: {
  kind: keyof typeof KINDS;
  activitySlug: string;
}) {
  const k = KINDS[kind];
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Kun redigerbar når den gemte note faktisk er hentet — ellers overskrives den.
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!activitySlug) return;
    setLoaded(false);
    k.load(activitySlug).then((n) => {
      setNote(n);
      setDraft(n);
      setLoaded(true);
    }, showLoadError);
  }, [activitySlug, k]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await k.save(activitySlug, draft.trim());
      setNote(draft.trim());
      setOpen(false);
      toast.success(`${k.noun[0].toUpperCase()}${k.noun.slice(1)} gemt`);
    } catch {
      toast.error(`Kunne ikke gemme ${k.noun}`);
    } finally {
      setSaving(false);
    }
  };

  const hasNote = note.trim().length > 0;

  return (
    <div className="panel">
      <button
        onClick={() => {
          setDraft(note);
          setOpen((v) => !v);
        }}
        disabled={!loaded}
        className="w-full flex items-center gap-3 text-left disabled:opacity-60"
      >
        <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-teamb-orange/15 border border-teamb-orange/30 shrink-0">
          <k.Icon className="w-4 h-4 text-white" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="tile-label text-white block">{k.title}</span>
          <span className="text-xs text-white/50 block truncate">
            {!loaded ? "Henter…" : hasNote ? note : k.empty}
          </span>
        </span>
        {open ? (
          <ChevronDown className="w-5 h-5 text-white/50 shrink-0" />
        ) : (
          <ChevronRight className="w-5 h-5 text-white/50 shrink-0" />
        )}
      </button>

      {open && (
        <div className="mt-4 space-y-3">
          <textarea
            className={`input ${k.minH} resize-y`}
            placeholder={k.placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <button onClick={handleSave} disabled={saving} className="primary-btn">
              <Save className="w-4 h-4 text-white" />
              {saving ? "Gemmer…" : "Gem"}
            </button>
            <button
              onClick={() => {
                setDraft(note);
                setOpen(false);
              }}
              className="ghost-btn"
            >
              Annuller
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
