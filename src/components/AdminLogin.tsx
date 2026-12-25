import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, Lock, LogOut, X } from "lucide-react";
import {
  LOCKOUT_SECONDS,
  clearAdminSession,
  codeLockedUntil,
  saveAdminSession,
  useAdminSession,
  verifyCode,
} from "@/lib/adminSession";
import { clearStaffSession, hasStaffSession, useSsoToken } from "@/lib/sso";
import { openChecklistPanel } from "@/components/checklist/cmCore";

const CODE_LENGTH = 6;
// Medarbejderkoder er 6 cifre; gamle koder og kundekoder er 4 tegn. Rene tal på 4 kan være starten på 6, så de sendes med knappen.
const AUTO_SEND = /^(\d{6}|(?=.*[A-Z]).{4})$/;
const CAN_SEND = /^(.{4}|\d{6})$/;

/**
 * Diskret admin-knap (lås) nederst på forsiden. Admin-sessionen gater kun
 * Checklist mode — resten af GEAR er åben som før.
 */
export default function AdminLogin() {
  const session = useAdminSession();
  useSsoToken(); // tegn igen ved log ind/ud
  const staff = hasStaffSession();
  const [open, setOpen] = useState(false);

  if (session) {
    return (
      <div className="flex flex-wrap justify-center gap-3" data-testid="admin-bar">
        <button
          type="button"
          className="ghost-btn"
          onClick={() => openChecklistPanel()}
          data-testid="admin-checklist"
        >
          <ClipboardCheck className="w-4 h-4 text-teamb-orange" />
          <span>Checklist mode</span>
        </button>
        <button
          type="button"
          className="ghost-btn"
          data-logout-all onClick={() => clearAdminSession()}
          data-testid="admin-logout"
          title={`Logget ind som ${session.name}`}
        >
          <LogOut className="w-4 h-4 text-white/60" />
          <span>Admin · Log ud</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex justify-center gap-2">
        {staff && (
          // Medarbejder-login fra login-skærmen: skal kunne afsluttes på delte tablets.
          <button
            type="button"
            data-logout-all onClick={() => clearStaffSession()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold tracking-[2px] uppercase text-white/35 hover:text-white/80 transition"
            data-testid="staff-logout"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log ud</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold tracking-[2px] uppercase text-white/35 hover:text-white/80 transition"
          data-testid="admin-open"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Admin</span>
        </button>
      </div>
      {open && <AdminLoginDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function AdminLoginDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const lockLeft = Math.max(0, Math.ceil((codeLockedUntil() - now) / 1000));
  const locked = lockLeft > 0;

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Tæl ned, mens bremsen er slået til.
  useEffect(() => {
    if (!locked) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [locked]);

  useEffect(() => {
    if (!locked && error.startsWith("For mange")) setError("");
  }, [locked, error]);

  const submit = async (value: string) => {
    if (loading) return;
    setLoading(true);
    setError("");
    const res = await verifyCode(value, true);
    setLoading(false);
    if (res.ok) {
      saveAdminSession(res.name, res.token);
      onClose();
      return;
    }
    setNow(Date.now());
    setError(
      res.reason === "rate_limited"
        ? `For mange forsøg. Prøv igen om ${LOCKOUT_SECONDS} sekunder.`
        : res.reason === "network"
          ? "Kunne ikke tjekke koden. Tjek forbindelsen og prøv igen."
          : res.reason === "not_admin"
            ? "Koden giver ikke admin-adgang."
            : "Forkert kode – prøv igen.",
    );
    setCode("");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const onChange = (raw: string) => {
    const val = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
    setCode(val);
    if (error && !locked) setError("");
    if (AUTO_SEND.test(val)) void submit(val);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
      onClick={onClose}
      data-testid="admin-dialog"
    >
      <div
        className="panel w-full max-w-xs relative bg-[#141414]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-login-title"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 text-white/50 hover:text-white"
          aria-label="Luk"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <Lock className="w-4 h-4 text-teamb-orange" />
          <h2 id="admin-login-title" className="text-sm font-bold tracking-[2px] uppercase text-white">
            Admin-login
          </h2>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (CAN_SEND.test(code)) void submit(code);
          }}
        >
          <label className="input-label" htmlFor="admin-code">
            Adminkode
          </label>
          <input
            ref={inputRef}
            id="admin-code"
            className="input text-center text-2xl tracking-[12px] font-bold"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            value={code}
            onChange={(e) => onChange(e.target.value)}
            disabled={loading || locked}
            placeholder="······"
            data-testid="admin-code"
          />
          <div className="min-h-[20px] mt-2 text-xs text-center" aria-live="polite">
            {loading ? (
              <span className="text-white/60">Tjekker…</span>
            ) : locked ? (
              <span className="text-red-400" data-testid="admin-error">
                For mange forsøg. Prøv igen om {lockLeft} sek.
              </span>
            ) : error ? (
              <span className="text-red-400" data-testid="admin-error">
                {error}
              </span>
            ) : (
              <span className="text-white/50">Giver adgang til Checklist mode.</span>
            )}
          </div>
          <button type="submit" disabled={loading || locked || !CAN_SEND.test(code)} className="mt-2 min-h-11 w-full rounded-lg font-bold text-white disabled:opacity-50" style={{ background: '#ff6600' }}>
            Log ind
          </button>
          <button type="button" data-new-code className="mt-3 min-h-11 w-full text-sm text-white underline">Glemt eller skift kode?</button>
        </form>
      </div>
    </div>
  );
}
