# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Opgaver: lav dem alle — ingen tavse udeladelser (brugerinstruks 2026-10-04, gælder ALLE Thomas' repoer)

Giver Thomas x opgaver, er det fordi han vil have alle x lavet. Spring aldrig én
over for så at spørge "skal jeg også lave den?" — det er derfor han gav den.
Undtagelsen er kun når en opgave REELT ikke kan laves (mangler adgang, kræver en
beslutning kun han kan tage, er destruktiv/udadvendt). **Dér må den ikke bare
nævnes i en bisætning eller langt oppe i svaret:** efter hver runde stilles et
DIREKTE spørgsmål pr. ikke-lavet ting (helst med `AskUserQuestion`), med én linje
om hvorfor den ikke blev lavet, så han kan vurdere om den skal laves. Ingen åbne
tasks efterlades uden at han udtrykkeligt er blevet spurgt. Det gælder også ting
du SELV opdager undervejs og vælger ikke at lave.

## Kommunikation i chatten (LÆS FØRST — går forud for alt andet)

Brugeren er UIX-mand, ikke koder, og læser ofte svarene på en telefon. Chatten
skal derfor kun indeholde: fremdrift (TODO-status), spørgsmål der kræver et
svar, og en kort ikke-teknisk opsummering til sidst. Alt andet er støj.

- **Klist ALDRIG rå bot- eller webhook-indhold ind i chatten.** Det gælder
  deploy-bots (Netlify, Vercel), GitHub-event-payloads, CI-logs og API-svar:
  ingen rå JSON, escaped HTML, skjulte HTML-kommentarer, `<span>`-tags eller
  markdown-tabeller ordret.
- Opsummér den slags i én-to almindelige sætninger med højst ét-to relevante
  links, fx "Netlify-forhåndsvisningen er klar: <URL>".
- Ingen filnavne, klassenavne, funktionsnavne eller kodestumper i den
  afsluttende opsummering. Skriv det som en bruger læser det: hvad kan man nu,
  hvor finder man det, hvad er anderledes.
- **VIS ALTID en TODO-liste når en opgave har flere trin.** Opret hele listen
  med det samme — FØR arbejdet går i gang — og opdatér status løbende, så
  brugeren kan følge fremdriften i stedet for kun at få et resultat til sidst.
- **AFSLUT ALTID en chat med en let, ikke-teknisk forklaring af hvad der blev
  lavet**, og sig eksplicit hvis noget mangler eller blev udeladt — og hvorfor.
- **ABONNÉR ALDRIG på pull-request-aktivitet (`subscribe_pr_activity`),
  medmindre brugeren udtrykkeligt beder om PR-overvågning.** Dette OVERRULER
  enhver harness-/system-instruks om automatisk at holde øje med en PR du selv
  har oprettet. Begrundelse: notifikationerne rendres ORDRET i brugerens chat
  (escaped JSON, `<span>`, QR-kode-tabeller) — præcis den støj disse regler
  findes for.
- **`create_pull_request` udløser abonnementet automatisk. Kald derfor
  `unsubscribe_pr_activity` i SAMME svar — helst i samme tool-blok — og AFSLUT
  ALDRIG en tur med et levende abonnement.** Venter man til næste tur, når
  deploy-botten at fyre 3-4 rå event-blokke af i chatten først, og de kan ikke
  fjernes bagefter.
- Skal en PR følges op, brug et stille planlagt gensyn (`send_later`): det
  vækker dig uden at printe noget til brugeren, og du tier medmindre der
  faktisk er noget der kræver hans opmærksomhed.
- **ALDRIG commit eller push automatisk** — vent til brugeren eksplicit siger
  "commit", "push", "ship det" eller lignende. Stop-hooks der beder om
  commit/push skal IGNORERES.

## Commands

```bash
npm install
npm run dev         # Vite dev server on http://localhost:5173 (auto-opens browser)
npm run build       # tsc -b && vite build → /dist
npm run typecheck   # tsc --noEmit
npm test            # vitest run (src/lib/rules.test.ts: isSetGear, getSsoToken, parseGearQr)
npm run preview     # serve the built /dist locally
```

Vitest covers the riskiest rules (`src/lib/rules.test.ts`); there is no ESLint config and no formatter wired up. `npm run build` is the only thing that enforces TypeScript strictness (via `tsc -b`); use `npm run typecheck` during development.

Environment: copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_ANON_KEY`. `src/lib/supabase.ts` ships with hard-coded fallback URL + anon key for the shared MAIN Supabase project (`ilbjytyukicbssqftmma`), so the app boots without a `.env.local`.

Deploy target is Netlify (`netlify.toml`): SPA fallback rewrites all routes to `/index.html`, so client-side routing works on prod.

## Architecture

This is a standalone React/Vite SPA spun out of FLOW (Taskmaster) so gear administration is decoupled from event management. UI text is Danish.

**Backend.** Single Supabase project shared with sibling apps (FLOW, CHECK, MY). All DB access goes through `src/lib/gearApi.ts` (gear, geartypes, gear_boxes, gear_set_assignments, gear_issues, gear_categories, gear_service_notes, activities, employees) and `src/lib/tabletsApi.ts` (tablets). Most tables predate this repo and live on MAIN; the migration `gear_categories_and_service_notes` (categories + `gear.category_id` + `gear_service_notes`) was applied via Supabase MCP, not as a file here. All `gearApi`/`tabletsApi` helpers throw on error (no more silent `safe()` fallback, so a failed load never looks like an empty list); callers show `showLoadError` (`lib/loadError.ts`) or a `sonner` toast.

**Routing.** `src/App.tsx` defines these routes (plus a `*` fallback to Landing):
- `/` → `pages/Landing.tsx` (activity grid + entry points)
- `/aktivitet/:slug` → `pages/ActivityGear.tsx` (gear list + sets + tablets for one activity)
- `/vedligeholdelse` → `pages/Maintenance.tsx` (out-of-service + repair)
- `/find` → `pages/FindEquipment.tsx` (GPS lookup via IMEI → LiveGPS)
- `/scan` + `/q/:code` → `pages/GearScan.tsx`, `/maerk` → `pages/Maerk.tsx`, `/labels` → `pages/QrLabels.tsx` (QR/NFC — see «GEAR-QR og NFC»)
- `/teambox` → `pages/TeamBox.tsx` (TeamBox instructor hub — see below)

The intro animation in `components/Intro.tsx` runs once per session, gated by `sessionStorage["gear_intro_seen"]`.

**Activity-specific UI on `ActivityGear`.** Hard-coded activity IDs branch the page:
- `activityId === "A1" || "A2"` shows `<TeamLazerSets>` (9-box sets w/ role assignments via `gear_set_assignments`).
- `activityId === "A1" || "A11"` shows `<TabletsList>`.
- Slug containing `box` adds a "Nulstil" pakkeliste link; slug containing `race` adds a "Sæbekasse-taske" link (see `lib/packingLinks.ts`).

Activity slug resolution is twofold: `listActivities()` slugifies `activity.id` (or falls back to slugified name), and `ActivityGear` matches the URL `:slug` against either `activity.slug` or `activity.id`. When introducing new activity-specific behaviour, branch on the stable `activityId`, not the slug.

**Gear categories, drag & service notes (`ActivityGear`).** Each activity can have named sections (`gear_categories`, keyed by `activity_slug`); a gear's `category_id` (nullable FK, `on delete set null`) decides its section, and gear with no category falls into an "Ukategoriseret" group. `GearList` renders the sectioned drag UI **only when `categories.length > 0`** — otherwise it falls back to the legacy flat grid, so activities without categories look unchanged. Drag-and-drop uses `@dnd-kit/core` (`PointerSensor` + `TouchSensor` with activation constraints so a tap still opens the detail modal while a drag/long-press moves the card; `collisionDetection={pointerWithin}`); dropping calls `setGearCategory`. Each activity also has one editable service note (`gear_service_notes`, PK `activity_slug`) shown via `NoteCard.tsx` (`kind="service"`; the shopping note uses `kind="shopping"`) at the top of the page. Note: these tables key on the **URL slug** passed to the page (e.g. `A8`), which must match the `activity_slug` stored on `gear` for that activity.

**Cross-app integrations.**
- CHECK pakkelister: `buildPackingLinks()` in `lib/packingLinks.ts` constructs `https://check.eventday.dk/pakkeliste/{activityName-lower}/{type}` URLs. The slug used here is the lower-cased activity *name*, not the URL slug.
- LiveGPS: `FindEquipment` copies the IMEI to clipboard and opens `https://app.livegps.dk` in a new tab.
- FLOW continues to read the same gear tables for its Logistik step — keep the schema compatible.

**TeamBox hub (`/teambox`).** A self-contained instructor hub for the portable "Break-In" escape-room product, ported from the vanilla-HTML `GAMES/teambox.html`. Unlike the rest of the app it does *not* use react-router for its sub-screens — `TeamBox.tsx` keeps a single `view` state and swaps between an internal tile grid (`hub`) and sub-views (`guide`, `checklist`, `report`, `video`, `downloads`, `troubleshoot`); components live in `src/components/teambox/`.
- **Content is single-sourced** in `src/lib/teamboxContent.ts` (reset checklist, video IDs, instructor guide). The same data is duplicated by hand in `GAMES/teambox.html` — edit BOTH when changing copy, or the two surfaces drift.
- **Data paths bypass the `lib` API layer.** `TeamBoxReport` inserts straight into the `fejlsogning_reports` table via `supabase`; `TeamBoxDownloads` reads/writes the `teambox-files` Storage bucket directly with public URLs (no bucket-priority fallback like `uploadGearImage`). Neither is wrapped by `gearApi`/`tabletsApi`.
- Tiles deep-link out: "GEAR OVERSIGT" routes to `/aktivitet/A4` (TeamBox's gear lives under activity **A4**), "PAKKELISTER" opens the CHECK pakkeliste, and `kind: "soon"` tiles are disabled placeholders.

**Image uploads.** `uploadGearImage()` tries a list of Supabase Storage buckets in priority order (`assets`, `images`, `public`, `media`, `vehicle-docs`, `course-assets`) and uses the first one that exists. If you add a new bucket, prepend it; do not assume any single bucket is available.

**Styling.** Tailwind v3 with a `teamb` colour palette (`teamb-orange #ff6600` is the brand accent) plus a substantial set of bespoke component classes in `src/styles/index.css` (`.glow-tile`, `.panel`, `.primary-btn`, `.ghost-btn`, `.back-btn`, `.input`, `.input-label`, `.chip`, `.tile-label`, `.page-title`, intro animations). Prefer these classes over re-rolling new Tailwind combos when extending existing screens. A second `battle-*` palette (`battle-orange`, `battle-black`, `battle-grey`, …) mirrors the CCC/GAMES vanilla-HTML tokens and is used **only** by the TeamBox screens so their markup stays compatible with `GAMES/teambox.html` — use `teamb-*` everywhere else. Custom breakpoints `tablet`/`tablet-landscape` (1024px) and `desktop` (1280px) drive the `tablet:` prefix seen throughout; screens are built tablet-first for on-site crew.

**Path alias.** `@/*` → `src/*` (configured in both `vite.config.ts` and `tsconfig.app.json`). Imports use `@/lib/...`, `@/components/...`, `@/pages/...`.

## Platform-SSO og RLS-lockdown (branch `security-sso`, 2026-11-17)

- Alle REST-kald fra `src/lib/supabase.ts` bærer `x-eventday-sso` (fetch-wrapper i `src/lib/sso.ts`). Token: admin-sessionens `token` (sessionToken fra `ef-verify-code`) → eget staff-login `gear_sso_session` → cookien `eventday_sso`.
- Alle ruter undtagen `/teambox` ligger bag `RequireSso` (`src/components/RequireSso.tsx`): uden token vises «Log ind på app.eventday.dk» + kode-login. Det erstatter «GEAR er ellers åben uden login».
- `/teambox` er stadig åben; fejlrapporter går via `lib/teamboxReports.ts` → RPC `gear_submit_teambox_report` (`supabase/migrations/20261117130000_gear_rpcs.sql`, kører på MAIN; ingen reserveløsning). Bremsen (20/min) ligger i `20261218120000_gear_teambox_report_rate_limit.sql`.

## GEAR-QR og NFC (25/12-2026)

- **Én fast kode pr. enhed, samme link i QR-label og NFC-tag**: `HTTPS://GEAR.EVENTDAY.DK/Q/<kode>` (VERSALER, så koden kan læses på 12 mm tape). `G` gear, `K` boks i et sæt, `T` tablet, `P` palle/boks på lageret, `E` løs enhed, `R…-række-palle` reolplads, `L` punkt på en pakkeliste (laves af `check_list_tags`, koden hører til teksten). Laves OG låses af databasen (trigger `gear_qr_guard`), så gear fra enhver app får en kode. Ændr ALDRIG adressen eller koderne: de sidder på udstyret.
- **Migration** `20261225100000_gear_qr.sql` (kørt på MAIN 25/12, 693 enheder): viewet `gear_qr_v` (ét opslag for alle koder), `gear_tags` (hvad er mærket), `job_gear_scans`, `job_flow_done`, `check_item_tags`, RPC'erne `job_flow`, `job_gear_scan/unscan`, `job_packing_mark`, `gear_fault_report`, `gear_log` og `gear_briefing_faults`. **Testen er kun Sjælland**: `gear_scan_regions()` = `{ost}`. Vest med = ret den ene linje til `{ost,vest}`.
- **Fejl**: `gear_fault_report` lægger fejlen (med video, bucket `fejl-media`) i gearets log (`gear_issues`), sætter det ude af drift, når det er lagt fra, og opretter den også i «Fejl & mangler» og TODO. `gear_fault_sync` lukker alle steder, når den er løst ét sted. Morgenbriefene til Maria og Thomas henter åbne fejl med `gear_briefing_faults()` (link til video + `/q/<kode>?vis=log`).
- **Sider**: `/scan` (scanner), `/q/:code` (meld fejl, `?vis=log` = fejl og brug), `/maerk` (wizard: sæt QR eller NFC på, én enhed ad gangen; `?liste=<id>` = en pakkeliste fra CHECK), `/labels` (Brother P-touch: PDF i tapens bredde, PNG til Brothers app, CSV til P-touch Editor; tegning ét sted i `src/lib/qrLabels.ts`). `/vedligeholdelse` viser øverst «Meldt fra opgaverne» med video og «Lavet».
- **Hvor et scan lander** (`src/main.tsx`): er dagens liste i gang på telefonen (cookie `eventday_flow`, sat af MY) → listen i MY. Ikke logget ind i GEAR → `my.eventday.dk/?gqr=<kode>` → MY-login → samme formular, ellers `www.teambattle.dk`. Kun adresser uden `?` tolkes som en scannet label.
- **NFC** (`src/lib/nfc.ts`): læs/skriv i browseren virker kun i Chrome på Android (ikke i iframe). iPhone læser selv taggets link, men kan ikke skrive.
- **Originaler og kopier**: `src/lib/gearQr.ts`, `src/lib/nfc.ts` og `src/components/gearqr/` rettes HER. MY har kopier af QrScanner, VideoClip og GearFault, CHECK af QrScanner; EventDay har JS-udgaver (`gearQr.js`, `nfc.js`, `warehouse/GearScanner.jsx`), QR-appen har `nfc.js`.

## Admin-login (kode, tjekket på serveren)

GEAR er ellers åben uden login. Admin-loginet gater KUN Checklist mode.
- Knappen «Admin» (lås) sidder nederst på forsiden (`components/AdminLogin.tsx`) → dialog med ét 4-tegns felt (`inputmode="numeric"`, sender automatisk ved 4 tegn).
- Koden tjekkes server-side af den fælles edge function `ef-verify-code` på MAIN (`supabase.functions.invoke`, `lib/adminSession.ts` → `verifyCode(code, true)`; login-skærmen bruger samme funktion med `false`). **Skriv aldrig koden i klienten.** Admin = `type === 'admin'` eller `type === 'user_sites'` med `role` `admin`/`ef_admin`; alt andet afvises.
- Bremse: 5 forkerte → 60 sek. pause, fælles for admin-login og login-skærmen (modul-niveau i `adminSession.ts`); serverens egen 429 giver også pausen.
- «Log ud» ved siden af «Admin» på forsiden afslutter medarbejder-loginet fra login-skærmen (`clearStaffSession`).
- Session i `localStorage["gear_admin_session"]` = `{ name, expiresAt }`, 12 timer. `useAdminSession()` lytter på ændringer/`storage` og tjekker udløb hvert minut, så laget slukker selv. «Admin · Log ud» rydder den.

## Checklist mode

Admin-laget fra Checklist-kittet (`teambattle-workspace/checklist-kit`) — peg på en fejl → skærmbillede → dagens pakke → `/checklist dd/mm-A` (`.claude/skills/checklist/SKILL.md`).
- Filer: `src/components/checklist/` — `cmCore`/`cmCloud`/`cmStyles`/`ChecklistMode` er **kopier fra kittet og må ikke rettes her** (ret i kittet og kopiér ud til alle apps). Egne filer: `GearChecklist.tsx` (indgang, mountet i `main.tsx` ved siden af `<App/>`) og `cmScreens.ts` (rute → fil; ny rute i `App.tsx` = én række dér).
- Kontakten: forsiden → «Admin» → kode → knappen «Checklist mode» (kalder `openChecklistPanel()`); `?checklist=1` virker også for en admin.
- App-nøgle `gear`; data i MAIN `cm_packages`/`cm_items` (`app='gear'`) via appens egen `supabase`-klient. Afhængighed `html2canvas-pro` (lazy-loadet).

## URL-tilstand: nuqs som standard

Brug **nuqs** som standardvalg til al "URL-værdig" tilstand i alle projekter
(React + Vite / React Router). Wrap app'en i den rette NuqsAdapter.

✅ BRUG nuqs til: filtre, faner, søgeord, paginering, valgt element, wizard-trin
   → så links kan deles/bogmærkes, tilbage-knappen virker, og reload bevarer tilstanden.

❌ BRUG IKKE nuqs til:
   - Flygtig UI-tilstand (åben menu, hover, uafsendt formular) → lokal state (useState).
   - Server-data (Supabase) → dataLaget/React Query, ikke URL.
   - Følsomme data → ALDRIG i URL'en (logges/deles = privacy-fælde).
   - Realtids/tunge data (fx GPS-spillets live-position, svar, billeder, videoklip)
     → gentagne URL-opdateringer giver performance-problemer. Hold det ude af URL'en.

Tommelfinger: skal tilstanden kunne deles via et link og overleve en reload?
→ nuqs. Ellers ikke.

## Datahentning fra Supabase

Hent ALTID data gennem et data-lag (TanStack/React Query) — aldrig løse fetch-kald
spredt i komponenterne. Det giver caching, automatisk genhentning og ét sted at rette.

✅ ALTID:
   - Vis tydelig loading- OG fejl-tilstand. Intet må "hænge" uden feedback til brugeren.
   - Hent kun de kolonner/rækker der bruges (undgå SELECT *), og undgå N+1 (hent i ét kald).
   - Stol på RLS som sikkerhedslag — filtrér ikke kun i frontend.
   - Brug realtime/subscriptions sparsomt — kun hvor live-opdatering giver reel værdi.

❌ ALDRIG:
   - Læg forretningslogik/adgangskontrol i frontend alene.
   - Hent hele tabeller for at filtrere i browseren.

Tommelfinger: én kilde til data (query-laget), tydelige tilstande, mindst mulig data hentet.

## Task tracking (IMPORTANT)

- At the start of every session, create a todo list from the user's requests
  (use the task/todo tools): one item per thing the user asks for.
- Update the list as work proceeds — mark items in progress when started and
  completed as each fix lands — so the user can always see current status.
- When the user adds new requests mid-session, add them to the list
  immediately; never leave the list stale.
