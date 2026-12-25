import { useState, type CSSProperties, type ReactNode } from 'react'
import { ExternalLink, Lock, RotateCw } from 'lucide-react'
import { verifyCode } from '../lib/adminSession'
import { LOGIN_URL, saveStaffSession, notifySsoChange, useSsoToken } from '../lib/sso'

/**
 * Login-krav efter RLS-lockdown: uden et gyldigt SSO-token svarer databasen ikke,
 * så i stedet for en tom app vises en dansk login-skærm. Man logger enten ind på
 * app.eventday.dk (cookien deles på .eventday.dk) eller direkte her med sin kode.
 */
export default function RequireSso({ appName, children }: { appName: string; children: ReactNode }) {
  const token = useSsoToken()
  if (token) return <>{children}</>
  return <LoginRequired appName={appName} />
}

const CODE_LENGTH = 6
// Medarbejderkoder er 6 cifre; gamle koder og kundekoder er 4 tegn. Rene tal på 4 kan være starten på 6, så de sendes med knappen.
const AUTO_SEND = /^(\d{6}|(?=.*[A-Z]).{4})$/
const CAN_SEND = /^(.{4}|\d{6})$/
const ORANGE = '#ff6600'

function LoginRequired({ appName }: { appName: string }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (value: string) => {
    if (!CAN_SEND.test(value) || busy) return
    setBusy(true)
    setError('')
    // Samme kode-tjek og samme bremse (5 forkerte → 60 sek.) som admin-loginet.
    const res = await verifyCode(value, false)
    if (res.ok && res.token) {
      saveStaffSession(res.name, res.token)
      return
    }
    setError(
      res.ok ? 'Koden giver ikke adgang her'
        : res.reason === 'rate_limited' ? 'For mange forsøg — vent et minut og prøv igen'
        : res.reason === 'network' ? 'Kunne ikke tjekke koden — prøv igen'
        : res.reason === 'not_admin' ? 'Koden giver ikke adgang her'
        : 'Forkert kode',
    )
    setCode('')
    setBusy(false)
  }

  const btn: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    padding: '12px 18px', borderRadius: 10, fontWeight: 700, fontSize: 15,
    border: 'none', cursor: 'pointer', textDecoration: 'none', color: '#fff',
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0b0b0f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: 'inherit' }}>
      <div style={{ width: '100%', maxWidth: 380, background: '#16161d', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Lock size={20} color="white" />
          <h1 style={{ margin: 0, fontSize: 20 }}>Log ind for at fortsætte</h1>
        </div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'rgba(255,255,255,0.7)' }}>
          {appName} viser interne data og kræver, at du er logget ind. Log ind på app.eventday.dk — så er du også logget ind her.
        </p>
        <a href={LOGIN_URL} style={{ ...btn, background: ORANGE }}>
          <ExternalLink size={18} color="white" />
          Log ind på app.eventday.dk
        </a>
        <button type="button" onClick={notifySsoChange} style={{ ...btn, background: 'rgba(255,255,255,0.08)' }}>
          <RotateCw size={18} color="white" />
          Jeg er logget ind — prøv igen
        </button>
        <form onSubmit={e => { e.preventDefault(); void submit(code) }} style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label htmlFor="sso-code" style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>Eller log ind med din kode</label>
          <input
            id="sso-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            value={code}
            disabled={busy}
            onChange={e => {
              const v = e.target.value.replace(/\s/g, '').toUpperCase().slice(0, CODE_LENGTH)
              setCode(v)
              if (AUTO_SEND.test(v)) void submit(v)
            }}
            placeholder="••••••"
            style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: '#0b0b0f', color: '#fff', fontSize: 20, letterSpacing: 8, textAlign: 'center' }}
          />
          {busy && <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>Tjekker koden…</div>}
          {error && <div role="alert" style={{ fontSize: 13, color: '#f87171' }}>{error}</div>}
          <button type="submit" disabled={busy || !CAN_SEND.test(code)} style={{ ...btn, background: ORANGE, opacity: busy || !CAN_SEND.test(code) ? 0.5 : 1 }}>Log ind</button>
          <button type="button" data-new-code style={{ ...btn, background: 'none', fontWeight: 400, fontSize: 14, textDecoration: 'underline' }}>Glemt eller skift kode?</button>
        </form>
      </div>
    </div>
  )
}
