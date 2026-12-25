import type { CmScreenDef } from './cmCore';

/**
 * Checklist mode — SKÆRM → FIL for GEAR. Skærmnøglen er ruten; filen er det,
 * Claude Code åbner først. Ny rute i App.tsx = én række her. Præcise stier
 * FØR `:param`-stier (første match vinder).
 */
export const GEAR_SCREENS: CmScreenDef[] = [
  { path: '/', label: 'Forside', file: 'src/pages/Landing.tsx' },
  { path: '/vedligeholdelse', label: 'Vedligeholdelse', file: 'src/pages/Maintenance.tsx' },
  { path: '/find', label: 'Find udstyr (GPS)', file: 'src/pages/FindEquipment.tsx' },
  { path: '/scan', label: 'Scan gear', file: 'src/pages/GearScan.tsx' },
  { path: '/q/:code', label: 'Scannet gear · meld fejl', file: 'src/components/gearqr/GearFault.tsx' },
  { path: '/labels', label: 'QR-labels · P-touch', file: 'src/pages/QrLabels.tsx' },
  { path: '/maerk', label: 'Mærk gear med QR eller NFC', file: 'src/pages/Maerk.tsx' },
  { path: '/teambox', label: 'TeamBox Hub', file: 'src/pages/TeamBox.tsx' },
  { path: '/aktivitet/:slug', label: 'Aktivitet · udstyr', file: 'src/pages/ActivityGear.tsx' },
];
