# GEAR by TEAMBATTLE

Standalone udstyrsdatabase for TEAMBATTLE-aktiviteter. Flyttet ud af FLOW (Taskmaster) til eget site så gear-administration ikke er koblet til event-management-appen.

**Live:** https://gear.eventday.dk

## Stack

- React 18 + TypeScript + Vite 6
- Tailwind CSS v3
- Supabase (MAIN instans `ilbjytyukicbssqftmma` — delt med FLOW, CHECK, MY m.fl.)
- React Router v6
- lucide-react + sonner

## Kom i gang

```bash
npm install
cp .env.example .env.local   # udfyld VITE_SUPABASE_ANON_KEY
npm run dev                  # åbner http://localhost:5173
npm run build                # produktions-build til /dist
npm test                     # tests (Vitest) for sæt-reglen og login-tokenet
```

## Struktur

```
src/
  pages/
    Landing.tsx          Aktivitets-grid + Admin/Log ud
    ActivityGear.tsx     Gear for én aktivitet + noter + CHECK pakkeliste-links
    Maintenance.tsx      Ude-af-drift + reparation + print
    FindEquipment.tsx    GPS-sporing via LiveGPS
    TeamBox.tsx          TeamBox-instruktørhub (åben uden login)
  components/
    GearList.tsx         Grid af gear med detalje-modal og kategorier (drag & drop)
    GearForm.tsx         Opret- og ret-formular (samme komponent)
    GearCreationModal.tsx
    GearBoxesGrid.tsx    9-boks-grid for TeamLazer-sæt
    NoteCard.tsx         Service- og indkøbsnote pr. aktivitet
    TeamLazerSets.tsx    Sæt-panel (A1/A2/A3)
    TabletsList.tsx      Tablets (A1/A11)
    RequireSso.tsx       Login-skærm
    AdminLogin.tsx       Admin-login (Checklist mode)
    teambox/             TeamBox-hubbens skærme
    checklist/           Checklist mode (kopi fra checklist-kittet)
  lib/
    supabase.ts          Client-singleton (sender SSO-token med)
    gearApi.ts           Gear-tabellerne (kaster ved fejl)
    tabletsApi.ts        Tablets (kaster ved fejl)
    sso.ts / adminSession.ts   Login og fælles kode-tjek
```

## Database

Bruger de eksisterende gear-tabeller på MAIN Supabase:

- `gear` — enheder (activity_slug, geartype_id, location, EMEI, batteri m.m.)
- `geartypes` — typer (fx Display, Gevær, Kaster)
- `gear_boxes` — bokse tilknyttet et sæt-gear
- `gear_set_assignments` — role-mapping for TeamLazer-sæt
- `gear_issues` + `gear_issue_attachments` — fejlrapporter
- `gear_categories`, `gear_service_notes`, `gear_shopping_notes`, `gear_links`
- `tablets`, `fejlsogning_reports` (TeamBox-rapporter via RPC), `activities`, `employees`

GEAR-specifikke databaseændringer ligger i `supabase/migrations/`. Se CLAUDE.md for detaljer.

## Integration

**→ CHECK pakkelister:** Hver aktivitets-side har knapper der åbner `check.eventday.dk/pakkeliste/{slug}/{type}` for relevante list-types (afgang, hjemkomst, nulstil for TeamBox, taske for TeamRace).

**← FLOW:** TaskmasterWizard i FLOW læser fortsat samme gear-tabeller til Logistik-step. Gear-administrationen (oprettelse, redigering, vedligeholdelse) flyttes hertil.
