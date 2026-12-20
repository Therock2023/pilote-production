export type PalletType = 'standard' | 'euro';

export type ShiftType = 'Matin' | 'Après-midi' | 'Nuit';

export const SHIFTS: readonly ShiftType[] = ['Matin', 'Après-midi', 'Nuit'];

export type MaterialTuple = readonly [
  code: string,
  name: string,
  rate: number,
  unit: string,
];

export interface MachineConfig {
  pallets: Partial<Record<PalletType, number>>;
  types: readonly PalletType[];
  materials: readonly MaterialTuple[];
  materialRatesByType?: Partial<Record<PalletType, Record<string, number>>>;
}

export interface MultiProductMachine {
  products: Record<string, MachineConfig>;
}

export type MachineEntry = MachineConfig | MultiProductMachine;

export type MachineCatalogMap = Record<string, MachineEntry>;

export interface PalletEntry {
  pallets: string;
  perte: string;
  fraction: string;
}

export type EntriesMap = Partial<Record<PalletType, PalletEntry>>;

export interface CalculatedMaterialLine {
  code: string;
  name: string;
  unit: string;
  qty: number;
  decimals: number;
}

export type CalculatedResult = Partial<
  Record<PalletType, CalculatedMaterialLine[]>
>;

export interface ProductionHistoryRecord {
  id: string;
  date: string;
  dateIso: string;
  createdAtMs: number;
  machine: string;
  product: string;
  shift: ShiftType;
  operator: string;
  selectedTypes?: PalletType[];
  entries: EntriesMap;
  lines: CalculatedResult;
  totals: Partial<Record<PalletType, number>>;
  ownerId?: string;
  source?: 'cloud' | 'local';
  syncStatus?: 'synced' | 'pending' | 'local';
}

export const HISTORY_STORAGE_KEY = 'productionHistory';
export const CATALOG_STORAGE_KEY = 'productionMachineCatalog';
export const OPERATOR_STORAGE_KEY = 'productionLastOperator';
export const PILOT_NAME_STORAGE_KEY = 'productionPilotName';
export const PENDING_SYNC_STORAGE_KEY = 'productionPendingSync';
export const CATALOG_PENDING_SYNC_KEY = 'productionCatalogPendingSync';
export const WORKSPACE_ID = 'copag-production';

export const TWO_DECIMAL_CODES = new Set([
  'CO-960212',
  'CO-960213',
  'CO-963757',
  'CO-963758',
  'EM-270305',
  'EM-270317',
  'EM-170184',
]);

/** Exact verbatim factory default machine and material rate dataset */
export const PRODUCTION_DATA: MachineCatalogMap = {
  'A3 SPEED 200G': {
    pallets: { standard: 4536, euro: 3726 },
    types: ['standard', 'euro'],
    materials: [
      ['EM-170390', 'PAILLE UHT BLANC BLEU', 1, 'UNITE'],
      [
        'CO-960213',
        'COLLE UHT PAILLE & BARQUETTE STRAWFIX 100 1606010-8000',
        0.00012,
        'KG',
      ],
      ['EM-170017', 'BARQUETTE UHT 241*160*123', 0.056, 'UNITE'],
      ['EM-270305', 'FILM THERMORÉTRACTABLE 300MM/45µ UHT', 0.00043, 'KG'],
      ['EM-270317', 'FILM UHT THERMORÉTRACTABLE 400MM/45µ', 0.00067, 'KG'],
      ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 5e-5, 'KG'],
    ],
  },
  'A3 SPEED 1L': {
    pallets: { standard: 1020, euro: 870 },
    types: ['standard', 'euro'],
    materials: [
      ['EM-170039', 'BOUCHON UHT BLANC HELICAP 27', 1, 'UNITE'],
      [
        'CO-960212',
        'COLLE UHT BOUCHON 27 CAPFIX 600 1606004-8000',
        0.00012,
        'KG',
      ],
      ['EM-170072', 'CARTON UHT POUTRE 1L*6 2*3 214*215 1L', 0.17, 'UNITE'],
      ['EM-270305', 'FILM THERMORÉTRACTABLE 300MM/45µ UHT', 0.0016, 'KG'],
      ['EM-170500', 'SCOTCH UHT BLANC 25*69µ', 0.16667, 'PIECE'],
      ['EM-170068', 'CARTON UHT INTERCALAIRE 117*97', 0.0049, 'UNITE'],
      ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
      ['EM-170080', 'CORNIERE ALUMINIUM 35*35*110MM', 0.00392, 'UNITE'],
    ],
    materialRatesByType: {
      euro: {
        'EM-170068': 0.00572,
        'EM-170080': 0.0046,
      },
    },
  },
  'A3 FLEX 150V + SPEED 500S': {
    pallets: { standard: 2142, euro: 1764 },
    types: ['standard', 'euro'],
    materials: [
      ['EM-170068', 'CARTON UHT INTERCALAIRE 117*97', 0.000467, 'UNITE'],
      ['EM-170080', 'CORNIERE ALUMINIUM 35*35*110MM', 0.001868, 'UNITE'],
      ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
      ['EM-270305', 'FILM THERMORÉTRACTABLE 300MM/45µ UHT', 0.001, 'KG'],
    ],
    materialRatesByType: {
      euro: {
        'EM-170068': 0.000567,
        'EM-170080': 0.002268,
      },
    },
  },
  'A3 FLEX 300V & 400V': {
    products: {
      '1L SQ': {
        pallets: { standard: 1020, euro: 870 },
        types: ['standard', 'euro'],
        materials: [
          ['EM-170039', 'BOUCHON UHT BLANC HELICAP 27', 1, 'UNITE'],
          ['EM-170068', 'CARTON UHT INTERCALAIRE 117*97', 0.0049, 'UNITE'],
          [
            'EM-170072',
            'CARTON UHT POUTRE 1L*6 2*3 214*215 1L',
            0.17,
            'UNITE',
          ],
          ['EM-170080', 'CORNIERE ALUMINIUM 35*35*110MM', 0.00392, 'UNITE'],
          ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
          ['EM-170500', 'SCOTCH UHT BLANC 25*69µ', 0.16667, 'PIECE'],
          [
            'CO-960212',
            'COLLE UHT BOUCHON 27 CAPFIX 600 1606004-8000',
            0.00012,
            'KG',
          ],
          ['EM-270305', 'FILM THERMORÉTRACTABLE 300MM/45µ UHT', 0.0016, 'KG'],
        ],
        materialRatesByType: {
          euro: {
            'EM-170068': 0.00575,
            'EM-170080': 0.0046,
          },
        },
      },
      '500ML SQ': {
        pallets: { standard: 1632, euro: 1392 },
        types: ['standard', 'euro'],
        materials: [
          ['EM-170039', 'BOUCHON UHT BLANC HELICAP 27', 1, 'UNITE'],
          ['EM-170068', 'CARTON UHT INTERCALAIRE 117*97', 0.00491, 'UNITE'],
          [
            'EM-170072',
            'CARTON UHT POUTRE 1L*6 2*3 214*215 1L',
            0.167,
            'UNITE',
          ],
          ['EM-170080', 'CORNIERE ALUMINIUM 35*35*110MM', 0.002451, 'UNITE'],
          ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
          ['EM-170500', 'SCOTCH UHT BLANC 25*69µ', 0.16667, 'PIECE'],
          [
            'CO-960212',
            'COLLE UHT BOUCHON 27 CAPFIX 600 1606004-8000',
            0.00012,
            'KG',
          ],
          ['EM-270305', 'FILM THERMORÉTRACTABLE 300MM/45µ UHT', 0.00089, 'KG'],
        ],
        materialRatesByType: {
          euro: {
            'EM-170068': 0.005748,
            'EM-170080': 0.002874,
          },
        },
      },
    },
  },
  'TBA8 1000S': {
    pallets: { standard: 1020 },
    types: ['standard'],
    materials: [
      ['EM-170038', 'BOUCHON UHT BLANC HELICAP 23', 1, 'UNITE'],
      ['EM-170068', 'CARTON UHT INTERCALAIRE 117*97', 0.00491, 'UNITE'],
      ['EM-170071', 'CARTON UHT POUTRE 1L*6 2*3 210*265 1L', 0.1667, 'UNITE'],
      ['EM-170080', 'CORNIERE ALUMINIUM 35*35*110MM', 0.00392, 'UNITE'],
      ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
      ['EM-170500', 'SCOTCH UHT BLANC 25*69µ', 0.16667, 'PIECE'],
      ['CO-963758', 'COLLE CAPFIX 600 1606005-8000', 0.00012, 'KG'],
      ['EM-270317', 'FILM UHT THERMORÉTRACTABLE 400MM/45µ', 0.002, 'KG'],
    ],
  },
  'A1 CLASSIC': {
    pallets: { standard: 3840 },
    types: ['standard'],
    materials: [
      ['EM-170391', 'PAILLE UHT TETRA CLASSIQUE', 1, 'UNITE'],
      ['CO-963757', 'COLLE STRAWFIX 100 1606010-8000', 0.000119, 'KG'],
      [
        'EM-171087',
        'BARQUETTE JUTOS COCKTAIL 100ML 197*150*225',
        0.041666666666666664,
        'UNITE',
      ],
      ['EM-170184', 'FILM ETIRABLE PRE-ETIRE 450*8µ', 0.00015, 'KG'],
    ],
  },
};

export function cloneCatalog(source: MachineCatalogMap): MachineCatalogMap {
  return JSON.parse(JSON.stringify(source)) as MachineCatalogMap;
}

export function hasProducts(entry: MachineEntry): entry is MultiProductMachine {
  return 'products' in entry;
}

export function getMachineConfig(
  catalog: MachineCatalogMap,
  machine: string,
  product: string
): MachineConfig | null {
  const entry = catalog[machine];
  if (!entry) return null;
  if (hasProducts(entry)) {
    return entry.products[product] ?? null;
  }
  return entry;
}

export function getProductNames(
  catalog: MachineCatalogMap,
  machine: string
): string[] {
  const entry = catalog[machine];
  if (!entry || !hasProducts(entry)) return [];
  return Object.keys(entry.products);
}

export function fmt(
  value: number | string | undefined | null,
  decimals: number | null = null
): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('fr-FR', {
    useGrouping: false,
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 6,
  });
}

export function getDecimals(code: string, unit?: string): number {
  if (TWO_DECIMAL_CODES.has(code)) return 2;
  if (unit === 'KG') return 2;
  return 0;
}

export function getMaterialRate(
  config: MachineConfig,
  type: PalletType,
  code: string,
  baseRate: number
): number {
  const override = config.materialRatesByType?.[type]?.[code];
  return override === undefined ? baseRate : override;
}

export function createEmptyEntry(): PalletEntry {
  return { pallets: '0', perte: '0', fraction: '0' };
}

export function ensureEntries(
  config: MachineConfig,
  entries: EntriesMap,
  activeTypes?: readonly PalletType[]
): EntriesMap {
  const next: EntriesMap = { ...entries };
  const typesToUse = activeTypes ?? config.types;
  for (const type of typesToUse) {
    if (!next[type]) {
      next[type] = createEmptyEntry();
    }
  }
  return next;
}

export function calculateTypeTotal(
  config: MachineConfig,
  type: PalletType,
  entry: PalletEntry | undefined
): number {
  const perPallet = config.pallets[type] ?? 0;
  const pallets = Number(entry?.pallets) || 0;
  const perte = Number(entry?.perte) || 0;
  const fraction = Number(entry?.fraction) || 0;
  return pallets * perPallet + perte + fraction;
}

export function calculateMaterials(
  config: MachineConfig,
  entries: EntriesMap,
  activeTypes?: readonly PalletType[]
): CalculatedResult {
  const out: CalculatedResult = {};
  const typesToUse = activeTypes ?? config.types;
  for (const type of typesToUse) {
    const qtyTotal = calculateTypeTotal(config, type, entries[type]);
    out[type] = config.materials.map(([code, name, rate, unit]) => ({
      code,
      name,
      unit,
      qty: qtyTotal * getMaterialRate(config, type, code, rate),
      decimals: getDecimals(code, unit),
    }));
  }
  return out;
}

export function getLocalDateIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function suggestCurrentShift(date = new Date()): ShiftType {
  const hour = date.getHours();
  if (hour >= 6 && hour < 14) return 'Matin';
  if (hour >= 14 && hour < 22) return 'Après-midi';
  return 'Nuit';
}

export function normalizeLegacyRecord(raw: Record<string, unknown>): ProductionHistoryRecord {
  const id = String(raw.id ?? `${Date.now()}`);
  const createdAtMs =
    typeof raw.createdAtMs === 'number'
      ? raw.createdAtMs
      : typeof raw.id === 'number'
        ? raw.id
        : Date.now();
  const dateLabel = String(raw.date ?? raw.dateLabel ?? new Date(createdAtMs).toLocaleString('fr-FR'));
  const dateIso =
    typeof raw.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateIso)
      ? raw.dateIso
      : getLocalDateIso(new Date(createdAtMs));
  const rawShift = String(raw.shift ?? '');
  const shift: ShiftType = SHIFTS.includes(rawShift as ShiftType)
    ? (rawShift as ShiftType)
    : 'Matin';

  return {
    id,
    date: dateLabel,
    dateIso,
    createdAtMs,
    machine: String(raw.machine ?? ''),
    product: String(raw.product ?? ''),
    shift,
    operator: String(raw.operator ?? '—'),
    selectedTypes: Array.isArray(raw.selectedTypes)
      ? (raw.selectedTypes.filter((t) => t === 'standard' || t === 'euro') as PalletType[])
      : undefined,
    entries: (raw.entries as EntriesMap) ?? {},
    lines: (raw.lines as CalculatedResult) ?? {},
    totals: (raw.totals as Partial<Record<PalletType, number>>) ?? {},
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : undefined,
    source: 'local',
  };
}

export function loadLocalHistory(): ProductionHistoryRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeLegacyRecord(item as Record<string, unknown>));
  } catch {
    return [];
  }
}

export function saveLocalHistory(records: ProductionHistoryRecord[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalCatalog(): MachineCatalogMap {
  try {
    const raw = window.localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return cloneCatalog(PRODUCTION_DATA);
    const parsed = JSON.parse(raw) as MachineCatalogMap;
    if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
      return cloneCatalog(PRODUCTION_DATA);
    }
    return parsed;
  } catch {
    return cloneCatalog(PRODUCTION_DATA);
  }
}

export function saveLocalCatalog(catalog: MachineCatalogMap): void {
  try {
    window.localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(catalog));
  } catch {
    // Ignore storage errors
  }
}

export function loadLastOperator(): string {
  try {
    return window.localStorage.getItem(OPERATOR_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLastOperator(name: string): void {
  try {
    window.localStorage.setItem(OPERATOR_STORAGE_KEY, name);
  } catch {
    // Ignore storage errors
  }
}

export function loadPilotName(uid?: string | null): string {
  try {
    if (uid) {
      const userVal = window.localStorage.getItem(`${PILOT_NAME_STORAGE_KEY}_${uid}`);
      if (userVal && userVal.trim()) return userVal.trim();
    }
    return (window.localStorage.getItem(PILOT_NAME_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function savePilotName(name: string, uid?: string | null): void {
  try {
    const clean = name.trim().slice(0, 80);
    if (uid) {
      window.localStorage.setItem(`${PILOT_NAME_STORAGE_KEY}_${uid}`, clean);
    }
    window.localStorage.setItem(PILOT_NAME_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
}

export function loadPendingSyncQueue(): ProductionHistoryRecord[] {
  try {
    const raw = window.localStorage.getItem(PENDING_SYNC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...normalizeLegacyRecord(item as Record<string, unknown>),
      syncStatus: 'pending' as const,
      source: 'local' as const,
    }));
  } catch {
    return [];
  }
}

export function savePendingSyncQueue(records: ProductionHistoryRecord[]): void {
  try {
    window.localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage errors
  }
}

export function isCatalogPendingSync(): boolean {
  try {
    return window.localStorage.getItem(CATALOG_PENDING_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCatalogPendingSync(pending: boolean): void {
  try {
    if (pending) {
      window.localStorage.setItem(CATALOG_PENDING_SYNC_KEY, '1');
    } else {
      window.localStorage.removeItem(CATALOG_PENDING_SYNC_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildResultCsv(
  machine: string,
  product: string,
  shift: ShiftType,
  operator: string,
  config: MachineConfig,
  entries: EntriesMap,
  lines: CalculatedResult,
  dateLabel: string,
  activeTypes?: readonly PalletType[]
): string {
  const typesToUse = activeTypes ?? config.types;
  const rows: string[][] = [
    ['PRODUCTION', machine, product || '', shift, operator || '', dateLabel],
    [],
  ];

  for (const type of typesToUse) {
    const entry = entries[type] ?? createEmptyEntry();
    const qtyTotal = calculateTypeTotal(config, type, entry);
    rows.push([type.toUpperCase()]);
    rows.push(['Palettes', 'Perte', 'Fraction', 'Total fabrication']);
    rows.push([
      String(entry.pallets || 0),
      String(entry.perte || 0),
      String(entry.fraction || 0),
      String(qtyTotal),
    ]);
    rows.push([]);
    rows.push(["Numéro d'article", "Nom d'article", 'Consommation', 'Unité']);
    for (const line of lines[type] ?? []) {
      rows.push([
        line.code,
        line.name,
        line.qty.toFixed(line.decimals),
        line.unit,
      ]);
    }
    rows.push([]);
  }

  return rows
    .map((row) =>
      row
        .map((cell) =>
          /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
        )
        .join(',')
    )
    .join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a self-contained HTML document formatted strictly for
 * 100mm × 160mm portrait thermal label printers (one page per pallet format).
 */
export function buildThermalTicketHtml(
  machine: string,
  product: string,
  shift: ShiftType,
  operator: string,
  config: MachineConfig,
  entries: EntriesMap,
  lines: CalculatedResult,
  dateLabel: string,
  activeTypes?: readonly PalletType[]
): string {
  const typesToUse = activeTypes ?? config.types;

  const sections = typesToUse
    .map((type) => {
      const entry = entries[type] ?? createEmptyEntry();
      const totalUnits = calculateTypeTotal(config, type, entry);
      const rows = (lines[type] ?? [])
        .map(
          (item) => `<tr>
            <td>${escapeHtml(item.code)}</td>
            <td>${escapeHtml(item.name)}</td>
            <td class="num">${escapeHtml(fmt(item.qty, item.decimals))}</td>
            <td>${escapeHtml(item.unit)}</td>
          </tr>`
        )
        .join('');

      return `<section class="ticket">
        <div class="head">
          <h1>PRODUCTION</h1>
          <div class="machine"><b>${escapeHtml(machine)}</b>${product ? ` — ${escapeHtml(product)}` : ''}</div>
          <h2>${escapeHtml(type.toUpperCase())}</h2>
          <div class="trace">Poste : <b>${escapeHtml(shift)}</b> · Opérateur : <b>${escapeHtml(operator || '—')}</b></div>
        </div>
        <div class="summary">
          <div class="metric"><span>Palettes</span><b>${escapeHtml(fmt(entry.pallets))}</b></div>
          <div class="metric"><span>Perte</span><b>${escapeHtml(fmt(entry.perte))}</b></div>
          <div class="metric"><span>Fraction</span><b>${escapeHtml(fmt(entry.fraction))}</b></div>
          <div class="metric"><span>Total fabrication</span><b>${escapeHtml(fmt(totalUnits))}</b></div>
        </div>
        <h3 class="cons-title">Consommation des matières</h3>
        <table>
          <thead>
            <tr>
              <th>Numéro d'article</th>
              <th>Nom d'article</th>
              <th class="num">Consommation</th>
              <th>Unité</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="date">Date : ${escapeHtml(dateLabel)}</p>
      </section>`;
    })
    .join('\n');

  const docTitle = `Production - ${machine}${product ? ` - ${product}` : ''}`;

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(docTitle)}</title>
<style>
  @page { size: 100mm 160mm portrait; margin: 3mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8pt;
  }
  .ticket {
    width: 94mm;
    min-height: 152mm;
    margin: 0 auto;
    padding: 2mm 0;
    page-break-after: always;
    break-after: page;
    overflow: hidden;
  }
  .ticket:last-of-type {
    page-break-after: auto;
    break-after: auto;
  }
  .head {
    text-align: center;
    border-bottom: 1px solid #000;
    padding-bottom: 2mm;
    margin-bottom: 2mm;
  }
  .head h1 { font-size: 13pt; margin: 0 0 1mm; letter-spacing: 0.4px; }
  .machine { font-size: 9pt; margin: 0; }
  .head h2 { font-size: 11pt; margin: 1mm 0 0; }
  .trace { font-size: 7pt; margin-top: 1.2mm; color: #111; }
  .summary {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5mm;
    margin: 2mm 0;
  }
  .metric { padding: 1.5mm; border: 1px solid #777; }
  .metric span { display: block; font-size: 7pt; }
  .metric b { font-size: 10pt; }
  .cons-title { font-size: 9pt; margin: 2mm 0 1mm; }
  table {
    width: 100%;
    font-size: 6.5pt;
    border-collapse: collapse;
    table-layout: fixed;
    margin-top: 1mm;
  }
  th, td {
    padding: 1.1mm 0.7mm;
    border: 1px solid #777;
    overflow-wrap: anywhere;
    vertical-align: top;
    text-align: left;
  }
  th { font-size: 6pt; }
  th:nth-child(1), td:nth-child(1) { width: 21%; }
  th:nth-child(2), td:nth-child(2) { width: 43%; }
  th:nth-child(3), td:nth-child(3) { width: 22%; }
  th:nth-child(4), td:nth-child(4) { width: 14%; }
  .num { text-align: right; }
  .date { font-size: 6pt; margin-top: 2mm; text-align: right; }
  @media screen {
    body { background: #e8f0f9; padding-bottom: 18px; }
    .ticket {
      background: #fff;
      padding: 4mm;
      margin: 12px auto;
      width: 100mm;
      min-height: 160mm;
      box-shadow: 0 2px 10px rgba(16,42,76,0.12);
    }
  }
  @media print {
    body { background: #fff !important; }
    .ticket {
      width: 94mm !important;
      margin: 0 !important;
      padding: 0 !important;
      box-shadow: none !important;
    }
  }
</style>
</head>
<body>
${sections}
</body>
</html>`;
}
