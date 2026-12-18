# Ponytail-audit af GEAR, 18-12-2026

**Hvad repoet gør:** GEAR er en web-app, hvor TEAMBATTLE's crew holder styr på udstyr pr. aktivitet: hvad der findes, hvad der er i stykker, sæt og bokse, tablets og GPS-opslag. Alt ligger i den fælles Supabase-database (MAIN), som også FLOW, CHECK, CREW og MY bruger. Desuden har appen en åben TeamBox-hub, som instruktører bruger på tablets uden at logge ind.
**Belastning jeg har regnet med:** et lille internt hold (cirka 5–20 personer på tablets og telefoner på én gang), nogle hundrede stykker udstyr og nogle få TeamBox-tablets uden login. Det er ikke en app med tusindvis af brugere.

---

## Skal rettes

1. **Et gear-navn kan køre skjult kode, når nogen trykker «Print»** (`src/pages/Maintenance.tsx:112-170`, `src/components/TeamLazerFrequencyOverview.tsx:144-202`)
   - **Hvad det er:** «Print rapport» på Vedligeholdelse og printknappen i TeamLazer-frekvensoversigten bygger en ny side ved at sætte navne, forklaringer og noter direkte ind i HTML-koden.
   - **Problem:** Teksten bliver ikke «renset». Lad os sige, at nogen (i GEAR, CREW eller FLOW, som deler tabellen) giver et gear et navn som `<img src=x onerror=…>`. Så kører den kode, så snart en anden person trykker Print. Print-vinduet hører til samme side som GEAR, så koden kan læse den gemte login-nøgle (token).
   - **Løsning:** Lav én lille funktion, der laver `<`, `>`, `&` og `"` om til ufarlige tegn. Kør alle tekstfelter igennem den i begge printfunktioner. Det er cirka 5 linjer, og de to steder kan bruge den samme funktion.
   - **Hvis vi springer over:** Ét ondsindet eller uheldigt navn i databasen kan stjæle en medarbejders adgang, hver gang nogen printer.

2. **TeamChallenge kan få 6 ekstra «SÆT» oprettet helt af sig selv** (`src/components/TeamLazerSets.tsx:139-162`)
   - **Hvad det er:** Når siden for A1 åbner, og der ingen sæt er, opretter koden automatisk «SÆT 1» til «SÆT 6».
   - **Problem:** Koden spørger, om der er sæt, før gear-listen overhovedet er hentet. Listen over gear-typer og selve gear-listen hentes samtidig. Kommer typerne først, er gear-listen stadig tom, og koden opretter 6 nye sæt, selvom der allerede findes sæt. Det samme sker, hvis hentningen fejler, for fejlen bliver vist som «ingen gear» (se fund 4). Åbner to personer siden på samme tid, kan der også komme 12.
   - **Løsning:** Lad kun den automatiske oprettelse køre, når hentningen er færdig og lykkedes (`loading === false` og ingen fejl). Endnu enklere: fjern den automatiske oprettelse og lad «Opret sæt»-knappen klare det.
   - **Hvis vi springer over:** Der dukker kopier af sæt op, og nogen skal rydde op i hånden. Gamle opgaver kan også ende på det forkerte sæt.

3. **TeamBox-nulstillingsrapporten kan forsvinde, mens skærmen siger «Fuldført»** (`src/components/teambox/TeamBoxChecklist.tsx:140-168`, `src/lib/teamboxReports.ts`, `supabase/migrations/20261117130000_gear_rpcs.sql`)
   - **Hvad det er:** Når instruktøren er færdig med tjeklisten på en TeamBox-tablet, gemmes en rapport i `fejlsogning_reports`.
   - **Problem:** Hvis det ikke lykkes at gemme, bliver fejlen kun skrevet i browserens skjulte log. Skærmen viser alligevel «Tjekliste fuldført – boxen er klar». Tablets'ene er ikke logget ind, og databasefunktionen til anonyme rapporter er ifølge filen «ikke anvendt endnu». Så snart tabellen bliver låst (som det allerede er sket for andre tabeller i november), fejler hver eneste nulstillingsrapport uden en lyd. Når der ikke er fundet fejl, bliver der heller ikke sendt en mail som reserve.
   - **Løsning:** (a) Kør migrationen på MAIN. (b) I `submitReport`: hvis der kommer en fejl, så vis den og sæt ikke «sendt». Det er 3 linjer, på samme måde som `TeamBoxReport.tsx` allerede gør.
   - **Hvis vi springer over:** Vi tror, at boksene er tjekket og klar, men der findes ingen rapport, når noget mangler ved næste event.

4. **Når en hentning fejler, ligner det, at der ingen data er, og det kan føre til forkerte skrivninger** (`src/lib/gearApi.ts:86-93` og alle læsninger, der bruger `safe()`; `src/pages/Maintenance.tsx:213-216`; `src/components/ServiceNote.tsx:17-23`; `src/lib/gearApi.ts:349-364`)
   - **Hvad det er:** Alle læsninger i gear-laget «sluger» fejl og giver en tom liste eller en tom tekst tilbage.
   - **Problem:** Brugeren kan ikke se forskel på «der er ingen» og «det virkede ikke». Konkrete eksempler: Vedligeholdelse viser et grønt «Alt gear er i drift», når hentningen fejler (fx udløbet login eller dårligt net). Service- og indkøbsnoten vises tom, og gemmer man så en ny tekst, bliver den gamle overskrevet. Bokse-gitteret tror, at sættet ikke har nogen bokse, og opretter 9 nye oven i de gamle.
   - **Løsning:** Lad læsningerne melde fejlen videre (fjern `safe()`), og vis én linje «Kunne ikke hente – prøv igen» de steder, hvor data vises. Vigtigst: i `ensureGearBoxesForGear` må der kun oprettes bokse, når læsningen faktisk lykkedes. Der bliver mindre kode, ikke mere.
   - **Hvis vi springer over:** Folk træffer beslutninger på et forkert billede («alt er i drift»), og der kommer stille dubletter og overskrevne noter.

5. **Når man gemmer eller sletter tablets, kan det fejle helt uden besked** (`src/lib/tabletsApi.ts`, `src/components/TabletsList.tsx:284-378`)
   - **Hvad det er:** Tablet-listen på A1 og A11, med opret, ret, dupliker, slet og «ret flere på én gang».
   - **Problem:** Alle fejl bliver kun skrevet i den skjulte log. Hvis «ret flere» fejler for nogle af dem, lukker vinduet alligevel, og alt ser gemt ud. Hvis slet fejler, står rækken bare stadig der, uden forklaring.
   - **Løsning:** Lad funktionerne melde fejlen videre, ligesom gear-funktionerne gør, og vis en `toast.error` i TabletsList. Ved «ret flere» skal der tælles, hvor mange der fejlede, og vinduet skal kun lukkes, hvis alle lykkedes.
   - **Hvis vi springer over:** Rettelser går tabt, uden at nogen opdager det, og listen passer ikke med virkeligheden.

## Bør rettes

6. **Et uploadet billede kan havne i den forkerte opbevaringsmappe** (`src/lib/gearApi.ts:377-402`)
   - **Hvad det er:** Når man uploader et gear-billede, prøver koden en række lagermapper i Supabase (assets, images, …, vehicle-docs, course-assets).
   - **Problem:** Meningen er kun at prøve den næste mappe, hvis mappen ikke findes. Men fejlen, der skulle stoppe forsøget (`throw error`), bliver fanget af koden selv. Derfor bliver alle fejl, fx «ingen adgang» eller «filen er for stor», til «prøv næste mappe». Gear-billeder kan derfor ende i `vehicle-docs` eller `course-assets`.
   - **Løsning:** Stop kun løkken med `continue`, når mappen ikke findes. Alle andre fejl skal sendes videre med det samme. Det kræver, at `throw` flyttes ud af `try`. Bedst er det at vælge én fast mappe.
   - **Hvis vi springer over:** Billeder havner i andre apps' mapper, og den rigtige fejlbesked forsvinder.

7. **Knapperne til upload og sletning vises for alle på den åbne TeamBox-side** (`src/components/teambox/TeamBoxDownloads.tsx:76-122`)
   - **Hvad det er:** «Downloads» i TeamBox-hubben viser filer fra lageret `teambox-files` og har knapper til at uploade og slette.
   - **Problem:** `/teambox` kræver ikke login, så alle, der har adressen, ser knapperne. Om sletning faktisk lykkes, afhænger af reglerne for lageret, og de ligger ikke i repoet. Hvis de stadig er åbne (som på den gamle HTML-side), kan alle slette eller overskrive instruktionsfiler.
   - **Løsning:** Vis kun upload og slet, når der er et login (`useSsoToken()`), og tjek, at lagerreglerne kræver en medarbejder for at skrive og slette.
   - **Hvis vi springer over:** Instruktører eller fremmede kan slette manualer ved et uheld eller med vilje.

8. **Et medarbejder-login kan ikke logges ud** (`src/lib/sso.ts:105-108`, `src/components/AdminLogin.tsx:42`)
   - **Hvad det er:** Den login-skærm, der kræver kode, gemmer et medarbejder-login i 12 timer.
   - **Problem:** Funktionen `clearStaffSession` findes, men den bliver ikke brugt nogen steder. «Admin · Log ud» rydder kun admin-loginet. På en delt tablet på stedet har den næste person derfor fuld adgang i op til 12 timer.
   - **Løsning:** Tilføj en lille «Log ud»-knap, der kalder `clearStaffSession()`. Den kan sidde ved siden af admin-knappen på forsiden.
   - **Hvis vi springer over:** Adgangen bliver hængende på fælles enheder.

9. **Ret-formularen skriver «Øst» på gear, som ikke har noget sted** (`src/components/GearEditForm.tsx:22`)
   - **Hvad det er:** Formularen, hvor man retter et gear.
   - **Problem:** Hvis feltet «Sted» er tomt (fx gear oprettet i FLOW), vises det som «Øst» og bliver også gemt som «Øst», selvom man kun har rettet navnet.
   - **Løsning:** Start med `item.location || ""`, og tilføj et tomt valg «—» i listen.
   - **Hvis vi springer over:** Gear får stille et forkert sted, og sorteringen efter Øst/Vest bliver forkert.

10. **Vedligeholdelse henter fejlrapporter én ad gangen** (`src/pages/Maintenance.tsx:41-47`; samme mønster i `src/components/TeamLazerSets.tsx:164-177`)
    - **Hvad det er:** For hvert gear, der er ude af drift, laver siden et særskilt kald til databasen, og et nyt kald starter først, når det forrige er færdigt.
    - **Problem:** Med 30 gear ude af drift kommer der 30 kald efter hinanden. Over mobilnet tager det flere sekunder, før siden er klar. Sæt-panelet gør det samme for sæt-tildelinger.
    - **Løsning:** Ét kald: `listGearIssues()` uden id (eller `.in("gear_id", ids)`), og grupper bagefter i koden. Det giver færre linjer.
    - **Hvis vi springer over:** Siden føles langsom, og den bliver langsommere, jo mere der er i stykker.

11. **Der er ingen tests for de regler, der kan gå mest galt** (`src/lib/gearApi.ts:42-55` `isSetGear`, `src/lib/sso.ts:30-77` token-tjek)
    - **Hvad det er:** `isSetGear` afgør, om et gear tæller som et sæt. Det styrer tallene på forsiden, hvad der skjules i listen, og hvornår der laves bokse. Token-tjekket afgør, om man er logget ind.
    - **Problem:** Repoet har slet ingen tests. Hvis nogen ændrer en lille regel (fx «set» i et navn), ændrer tal og skjult gear sig uden advarsel.
    - **Løsning:** Lav én lille testfil med Vitest (én ekstra udvikler-pakke, som passer til Vite), med en håndfuld eksempler på navne og typer til `isSetGear` og et udløbet eller gyldigt token til `getSsoToken`.
    - **Hvis vi springer over:** Fejl i disse regler bliver først opdaget af crew på stedet.

12. **To næsten ens gear-formularer** (`src/components/GearForm.tsx`, `src/components/GearEditForm.tsx`)
    - **Hvad det er:** Formularerne «Opret gear» og «Ret gear» har de samme felter og den samme logik til at oprette gear-typer, skrevet to gange.
    - **Problem:** De er allerede begyndt at glide fra hinanden: «virkende geværer» og «crew-note» findes kun i Ret, og «Vælg»-teksterne er forskellige. Hvert nyt felt skal laves to gange.
    - **Løsning:** Lav én formular, der tager et valgfrit `item`. Uden `item` opretter den, med `item` retter den. Cirka 110 linjer færre.
    - **Hvis vi springer over:** Flere forskelle og dobbelt arbejde ved hver ændring.

13. **Service-note og Indkøbsnote er kopier af hinanden** (`src/components/ServiceNote.tsx`, `src/components/ShoppingNote.tsx`)
    - **Hvad det er:** To kort øverst på aktivitetssiden, og de er ens bortset fra tekster, ikon og tabel.
    - **Problem:** En rettelse i det ene kort (fx fejlvisningen fra fund 4) skal huskes i det andet også.
    - **Løsning:** Én komponent `NoteCard`, der får titel, ikon, pladsholdertekst og de to funktioner til at hente og gemme. Cirka 85 linjer færre.
    - **Hvis vi springer over:** Kortene glider fra hinanden over tid.

14. **Login med kode findes to steder med forskellige regler** (`src/components/RequireSso.tsx:24-45`, `src/lib/adminSession.ts:89-105`)
    - **Hvad det er:** Både admin-loginet og login-skærmen kalder `ef-verify-code` med en 4-tegns kode.
    - **Problem:** De tolker serverens svar forskelligt (fx hvad «forkert kode» er), og kun admin-loginet har pausen på 60 sekunder efter 5 forkerte forsøg.
    - **Løsning:** Lad login-skærmen bruge den samme funktion til at tjekke koden som admin-loginet (gerne med en parameter til «medarbejder er nok»). Cirka 30 linjer færre og samme opførsel begge steder.
    - **Hvis vi springer over:** To slags fejlbeskeder og to forskellige bremser for det samme login.

## Rart at have

15. **Død kode og en forældet README** (`src/lib/gearApi.ts:466-469`, `README.md`)
    - **Hvad det er:** `upsertActivity` bliver ikke brugt nogen steder. README nævner filer, der ikke findes (`activities.ts`, `OutOfServiceOverview.tsx`), og påstår, at der ikke skal bruges migrationer.
    - **Problem:** Det vildleder den næste, der læser koden.
    - **Løsning:** Slet funktionen, og ret README, så den svarer til CLAUDE.md.
    - **Hvis vi springer over:** Små misforståelser og spildt tid.

16. **Reserveløsningen i TeamBox-rapporten skjuler den rigtige fejl** (`src/lib/teamboxReports.ts:28-38`)
    - **Hvad det er:** Hvis den nye databasefunktion fejler, prøver koden at skrive direkte i tabellen i stedet.
    - **Problem:** Det sker også, når databasefunktionen siger nej med god grund (fx manglende beskrivelse). Brugeren ser så en uforståelig adgangsfejl i stedet for den rigtige besked.
    - **Løsning:** Når migrationen er kørt (fund 3), skal reserveløsningen slettes, og databasefunktionens egen fejl skal vises. Cirka 12 linjer færre.
    - **Hvis vi springer over:** Forvirrende fejlbeskeder på TeamBox-tablets.

17. **Den anonyme rapport-funktion har ingen bremse** (`supabase/migrations/20261117130000_gear_rpcs.sql`)
    - **Hvad det er:** Alle med den offentlige nøgle kan kalde `gear_submit_teambox_report`.
    - **Problem:** Et lille script kan lave tusindvis af falske fejlrapporter på få minutter, fordi funktionen ikke sætter nogen grænse.
    - **Løsning:** Tilføj et tjek i funktionen: afvis, hvis der allerede er kommet mere end fx 20 TeamBox-rapporter inden for det sidste minut. Det er få linjer SQL.
    - **Hvis vi springer over:** Det er usandsynligt med den nuværende belastning, men rapportlisten kan blive oversvømmet.

18. **Forsiden henter alt om alt gear bare for at tælle** (`src/pages/Landing.tsx:23-31`, `src/lib/gearApi.ts:95-108`)
    - **Hvad det er:** Tallene på forsiden kommer fra en hentning af hele gear-tabellen med alle kolonner.
    - **Problem:** Det er fint med nogle hundrede rækker, men det henter langt mere end der bruges (beskrivelser, noter, billedlinks).
    - **Løsning:** Hent kun `id, name, activity_slug, out_of_service, geartype` til forsiden.
    - **Hvis vi springer over:** Forsiden bliver lidt langsommere på mobilnet, efterhånden som der kommer mere gear.

---

**Konklusion:** Appen er overskuelig og fornuftigt bygget, men ret 1–3 først: print-hullet (1), de 6 sæt, der kan blive oprettet af sig selv (2), og TeamBox-rapporter, der kan forsvinde (3, husk at køre migrationen). Ret derefter fund 4, så fejl ikke længere ligner tomme lister.

**Slank: -240 linjer, -0 afhængigheder mulige.** (Primært fund 12, 13, 14, 15 og 16. Alle pakker bliver faktisk brugt. Fund 11 tilføjer én udviklerpakke.)

**Ikke tjekket:**
- `npm run typecheck` er ikke kørt, fordi `node_modules` ikke er installeret, og jeg har ikke installeret noget.
- Databasens adgangsregler (RLS) og lagerreglerne på MAIN ligger ikke i repoet. Kun den ene migration er læst. Om tabellerne og `teambox-files` faktisk er låst, er ikke kontrolleret.
- Serverfunktionerne `ef-verify-code` og `gear-location-sync` ligger ikke i repoet.
- Checklist-kittets filer (`cmCore`, `cmCloud`, `cmStyles`, `ChecklistMode`) er kun skimmet. Jeg fandt intet konkret. Eventuelle rettelser hører hjemme i kittet, ikke her.
- Selve skærmdelen af `TabletsList.tsx`, `TeamLazerSets.tsx` (fra linje 400) og `BatteryChangeModal.tsx` er kun skimmet. Logikken er læst.
- Om teksterne i `GAMES/teambox.html` stadig stemmer med `teamboxContent.ts`, er ikke tjekket (filen ligger uden for repoet).
