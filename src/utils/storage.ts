import {DEFAULT_EQUIPMENT_LIBRARY} from '../data/defaultEquipment';
import {
  AccessorySpec,
  CableSpec,
  Customer,
  EquipmentLibrary,
  InverterSpec,
  SolarPanelSpec,
  SolarProject,
} from '../types/solar';
import {
  convertUsdRateToPkr,
  convertUsdToPkr,
  DEFAULT_CURRENCY,
  DEFAULT_USD_TO_PKR_RATE,
  getStoredUsdToPkrRate,
} from './currency';
import {autoConfigureQuickString} from './electricalCalc';
import {autoFillRoofPanels, buildRectangleRoof} from './solarGeo';
import {estimateClimateFromLatitude} from './solarSim';

const STORAGE_KEYS = {
  projects: 'msd_projects_v1',
  customers: 'msd_customers_v1',
  equipment: 'msd_equipment_v1',
  pin: 'msd_access_pin_v1',
  legacyUsdBackup: 'msd_legacy_usd_backup_v1',
};

export interface FullBackupPayload {
  app: 'Shahid Electrical Solar Energy' | 'MY SOLAR DESIGNER';
  exportedAt: string;
  version: number;
  currency?: 'PKR' | 'USD';
  usdToPkrRateUsed?: number;
  projects: SolarProject[];
  customers: Customer[];
  equipment: EquipmentLibrary;
}

export interface CurrencyMigrationSummary {
  migrated: boolean;
  rate: number;
  convertedProjects: number;
  convertedPanels: number;
  convertedInverters: number;
  convertedCables: number;
  convertedAccessories: number;
  backupSaved: boolean;
  migratedAt: string;
}

function toFiniteNumber(val: unknown, fallback: number = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Safely migrate legacy USD equipment & project records to PKR using USD_TO_PKR_RATE.
 * - Never double-converts already migrated PKR records (checks explicit legacy USD fields or currency === 'USD').
 * - Removes deprecated USD keys from migrated objects so subsequent loads are idempotent.
 * - Preserves all customer data, roof geometry, panels, electrical stringing, climate, losses, notes, and history.
 */
export function migrateWorkspaceToPkr(
  rawProjects: unknown[],
  rawEquipment: unknown,
  rate: number = getStoredUsdToPkrRate()
): {
  projects: SolarProject[];
  equipment: EquipmentLibrary;
  summary: CurrencyMigrationSummary;
} {
  let convertedProjects = 0;
  let convertedPanels = 0;
  let convertedInverters = 0;
  let convertedCables = 0;
  let convertedAccessories = 0;

  const eq = (rawEquipment ?? {}) as {
    panels?: Record<string, unknown>[];
    inverters?: Record<string, unknown>[];
    cables?: Record<string, unknown>[];
    accessories?: Record<string, unknown>[];
  };

  const panels: SolarPanelSpec[] = (eq.panels ?? []).map((item) => {
    const hasPkr = typeof item.pricePkr === 'number' && Number.isFinite(item.pricePkr);
    const hasUsd = typeof item.priceUsd === 'number' && Number.isFinite(item.priceUsd);
    const clone = {...item} as Record<string, unknown>;
    if (!hasPkr && hasUsd) {
      clone.pricePkr = convertUsdToPkr(item.priceUsd as number, rate);
      clone.conversionRateUsed = rate;
      convertedPanels += 1;
    } else if (!hasPkr) {
      clone.pricePkr = 0;
    }
    delete clone.priceUsd;
    return clone as unknown as SolarPanelSpec;
  });

  const inverters: InverterSpec[] = (eq.inverters ?? []).map((item) => {
    const hasPkr = typeof item.pricePkr === 'number' && Number.isFinite(item.pricePkr);
    const hasUsd = typeof item.priceUsd === 'number' && Number.isFinite(item.priceUsd);
    const clone = {...item} as Record<string, unknown>;
    if (!hasPkr && hasUsd) {
      clone.pricePkr = convertUsdToPkr(item.priceUsd as number, rate);
      clone.conversionRateUsed = rate;
      convertedInverters += 1;
    } else if (!hasPkr) {
      clone.pricePkr = 0;
    }
    delete clone.priceUsd;
    return clone as unknown as InverterSpec;
  });

  const cables: CableSpec[] = (eq.cables ?? []).map((item) => {
    const hasPkr = typeof item.pricePerMeterPkr === 'number' && Number.isFinite(item.pricePerMeterPkr);
    const hasUsd = typeof item.pricePerMeterUsd === 'number' && Number.isFinite(item.pricePerMeterUsd);
    const clone = {...item} as Record<string, unknown>;
    if (!hasPkr && hasUsd) {
      clone.pricePerMeterPkr = convertUsdRateToPkr(item.pricePerMeterUsd as number, rate);
      clone.conversionRateUsed = rate;
      convertedCables += 1;
    } else if (!hasPkr) {
      clone.pricePerMeterPkr = 0;
    }
    delete clone.pricePerMeterUsd;
    return clone as unknown as CableSpec;
  });

  const accessories: AccessorySpec[] = (eq.accessories ?? []).map((item) => {
    const hasPkr = typeof item.pricePkr === 'number' && Number.isFinite(item.pricePkr);
    const hasUsd = typeof item.priceUsd === 'number' && Number.isFinite(item.priceUsd);
    const isPerWp = String(item.unit ?? '').toLowerCase().includes('wp');
    const clone = {...item} as Record<string, unknown>;
    if (!hasPkr && hasUsd) {
      clone.pricePkr = isPerWp
        ? convertUsdRateToPkr(item.priceUsd as number, rate)
        : convertUsdToPkr(item.priceUsd as number, rate);
      clone.conversionRateUsed = rate;
      convertedAccessories += 1;
    } else if (!hasPkr) {
      clone.pricePkr = 0;
    }
    delete clone.priceUsd;
    return clone as unknown as AccessorySpec;
  });

  const projects: SolarProject[] = (rawProjects ?? []).map((raw) => {
    const p = {...(raw as Record<string, unknown>)} as Record<string, unknown>;
    const hasPkr = typeof p.tariffPkrPerKwh === 'number' && Number.isFinite(p.tariffPkrPerKwh);
    const hasUsd = typeof p.tariffUsdPerKwh === 'number' && Number.isFinite(p.tariffUsdPerKwh);
    const explicitUsd = p.currency === 'USD';

    const alreadyConverted =
      typeof p.exchangeRateUsed === 'number' && Number.isFinite(p.exchangeRateUsed);

    if (hasUsd && (!hasPkr || explicitUsd)) {
      p.tariffPkrPerKwh = convertUsdRateToPkr(p.tariffUsdPerKwh as number, rate);
      p.currency = DEFAULT_CURRENCY;
      p.exchangeRateUsed = rate;
      convertedProjects += 1;
    } else if (explicitUsd && hasPkr && !alreadyConverted) {
      p.tariffPkrPerKwh = convertUsdRateToPkr(p.tariffPkrPerKwh as number, rate);
      p.currency = DEFAULT_CURRENCY;
      p.exchangeRateUsed = rate;
      convertedProjects += 1;
    } else {
      if (!hasPkr) p.tariffPkrPerKwh = convertUsdRateToPkr(0.12, rate);
      else p.tariffPkrPerKwh = toFiniteNumber(p.tariffPkrPerKwh, convertUsdRateToPkr(0.12, rate));
      p.currency = DEFAULT_CURRENCY;
    }
    delete p.tariffUsdPerKwh;
    return p as unknown as SolarProject;
  });

  const migrated =
    convertedProjects > 0 ||
    convertedPanels > 0 ||
    convertedInverters > 0 ||
    convertedCables > 0 ||
    convertedAccessories > 0;

  return {
    projects,
    equipment: {panels, inverters, cables, accessories},
    summary: {
      migrated,
      rate,
      convertedProjects,
      convertedPanels,
      convertedInverters,
      convertedCables,
      convertedAccessories,
      backupSaved: false,
      migratedAt: new Date().toISOString(),
    },
  };
}

export function hasLegacyUsdBackup(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEYS.legacyUsdBackup));
  } catch {
    return false;
  }
}

export function exportLegacyUsdBackupJson(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.legacyUsdBackup);
    if (!raw) return false;
    const blob = new Blob([raw], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shahid-solar-pre-pkr-usd-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch {
    return false;
  }
}

export function createSampleData(): {
  customers: Customer[];
  projects: SolarProject[];
  equipment: EquipmentLibrary;
} {
  const equipment = structuredClone(DEFAULT_EQUIPMENT_LIBRARY);
  const now = new Date().toISOString();

  const customers: Customer[] = [
    {
      id: 'cust-atlas',
      companyName: 'Atlas Logistics Warehousing',
      contactName: 'Tariq Mahmood',
      email: 't.mahmood@atlaslogistics.example',
      phone: '+971 50 482 1190',
      address: 'Plot 14, Industrial City Road',
      city: 'Dubai, UAE',
      notes: 'Main cold-chain logistics hub. Prefers Tier-1 N-type modules.',
      createdAt: '2026-10-12T08:00:00Z',
    },
    {
      id: 'cust-apex-textiles',
      companyName: 'Apex Spinning & Textiles Ltd.',
      contactName: 'Salman Qureshi',
      email: 'facilities@apextextiles.example',
      phone: '+92 300 412 8890',
      address: 'Block B, Sundar Industrial Estate',
      city: 'Lahore, Pakistan',
      notes: 'Daytime factory load 900 kW peak. Looking for net metering offset.',
      createdAt: '2026-11-04T10:30:00Z',
    },
    {
      id: 'cust-meridian-foods',
      companyName: 'Meridian Cold Storage',
      contactName: 'Hannah Brooks',
      email: 'h.brooks@meridianfoods.example',
      phone: '+1 816 555 0147',
      address: '1500 W 12th St',
      city: 'Kansas City, MO, USA',
      notes: 'Completed feasibility layout awaiting final structural certification.',
      createdAt: '2026-09-18T14:15:00Z',
    },
  ];

  // Sample Project 1: Large commercial warehouse roof with realistic polygon & keepouts
  const p1Center = {lat: 24.9852, lng: 55.1492};
  const p1RoofPts = buildRectangleRoof(p1Center, 68, 42, 180);
  const p1Keepout1 = buildRectangleRoof({lat: p1Center.lat + 0.00004, lng: p1Center.lng - 0.00012}, 5, 4, 180);
  const p1Keepout2 = buildRectangleRoof({lat: p1Center.lat - 0.00005, lng: p1Center.lng + 0.00015}, 6, 4.5, 180);
  const p1Panel = equipment.panels[0]; // Jinko 585W
  const p1Inverter = equipment.inverters[0]; // Sungrow 110kW
  const p1Climate = estimateClimateFromLatitude(p1Center.lat);

  const p1Roof = {
    id: 'roof-main-1',
    name: 'Main Warehouse Roof',
    points: p1RoofPts,
    visible: true,
    rules: {
      panelId: p1Panel.id,
      orientation: 'landscape' as const,
      rowSpacingM: 0.65,
      moduleSpacingM: 0.04,
      setbackM: 1.5,
      azimuthDeg: 180,
      tiltDeg: 10,
      rackingType: 'Fixed Tilt Racking' as const,
      heightM: 12,
      alignment: 'center' as const,
    },
  };
  const p1Keepouts = [
    {id: 'ko-1', name: 'HVAC Unit A', points: p1Keepout1, heightM: 2.1, setbackM: 1.0},
    {id: 'ko-2', name: 'Skylight / Exhaust', points: p1Keepout2, heightM: 1.4, setbackM: 1.0},
  ];
  const p1Panels = autoFillRoofPanels(p1Roof, p1Keepouts, p1Panel, p1Center, 'grp-default');
  const p1Assignments = autoConfigureQuickString(
    p1Panels.length,
    p1Inverter,
    p1Panel,
    p1Climate,
    equipment.cables,
    1.25
  );

  // Sample Project 2: Industrial factory
  const p2Center = {lat: 31.2965, lng: 74.1835};
  const p2RoofPts = buildRectangleRoof(p2Center, 54, 34, 180);
  const p2Panel = equipment.panels[1]; // JA Solar 550W
  const p2Inverter = equipment.inverters[1]; // Huawei 50kW
  const p2Climate = estimateClimateFromLatitude(p2Center.lat);
  const p2Roof = {
    id: 'roof-factory-1',
    name: 'Spinning Hall Shed A',
    points: p2RoofPts,
    visible: true,
    rules: {
      panelId: p2Panel.id,
      orientation: 'portrait' as const,
      rowSpacingM: 0.55,
      moduleSpacingM: 0.03,
      setbackM: 1.2,
      azimuthDeg: 180,
      tiltDeg: 12,
      rackingType: 'Flush Roof Mount' as const,
      heightM: 10,
      alignment: 'center' as const,
    },
  };
  const p2Panels = autoFillRoofPanels(p2Roof, [], p2Panel, p2Center, 'grp-default');
  const p2Assignments = autoConfigureQuickString(
    p2Panels.length,
    p2Inverter,
    p2Panel,
    p2Climate,
    equipment.cables,
    1.2
  );

  // Sample Project 3: Completed US Commercial Cold Storage
  const p3Center = {lat: 39.1005, lng: -94.6034};
  const p3RoofPts = buildRectangleRoof(p3Center, 50, 32, 180);
  const p3Panel = equipment.panels[2]; // LONGi 575W
  const p3Inverter = equipment.inverters[2]; // SMA CORE1 50kW
  const p3Climate = estimateClimateFromLatitude(p3Center.lat);
  const p3Roof = {
    id: 'roof-cold-1',
    name: 'North Cold Storage Deck',
    points: p3RoofPts,
    visible: true,
    rules: {
      panelId: p3Panel.id,
      orientation: 'landscape' as const,
      rowSpacingM: 0.9,
      moduleSpacingM: 0.04,
      setbackM: 1.8,
      azimuthDeg: 180,
      tiltDeg: 10,
      rackingType: 'East-West Ballasted' as const,
      heightM: 9,
      alignment: 'center' as const,
    },
  };
  const p3Panels = autoFillRoofPanels(p3Roof, [], p3Panel, p3Center, 'grp-default');
  const p3Assignments = autoConfigureQuickString(
    p3Panels.length,
    p3Inverter,
    p3Panel,
    p3Climate,
    equipment.cables,
    1.2
  );

  const projects: SolarProject[] = [
    {
      id: 'proj-atlas-wh',
      name: 'Atlas Distribution Warehouse',
      customerId: customers[0].id,
      buildingType: 'Warehouse',
      status: 'Active',
      favorite: true,
      locationName: 'Jebel Ali Industrial Area, Dubai',
      center: p1Center,
      zoom: 19,
      createdAt: '2026-11-12T09:15:00Z',
      updatedAt: now,
      roofs: [p1Roof],
      keepouts: p1Keepouts,
      panelGroups: [{id: 'grp-default', name: 'Array Group A', color: '#2563eb'}],
      panels: p1Panels,
      electrical: {assignments: p1Assignments, systemVoltagePreference: 1000},
      climate: p1Climate,
      losses: {
        shadingPct: 2.5,
        soilingPct: 3.5,
        lidPct: 1.0,
        mismatchPct: 1.5,
        dcWiringPct: 1.4,
        acWiringPct: 1.0,
        availabilityPct: 1.0,
        albedo: 0.25,
      },
      currency: DEFAULT_CURRENCY,
      exchangeRateUsed: DEFAULT_USD_TO_PKR_RATE,
      tariffPkrPerKwh: convertUsdRateToPkr(0.12, DEFAULT_USD_TO_PKR_RATE),
      mountingId: equipment.accessories[0].id,
      notes: 'Designed for high-irradiance metal sheet warehouse roof with 1.5 m fire walkway setback.',
      history: [
        {
          id: 'h-1',
          timestamp: '2026-11-12T09:15:00Z',
          action: 'Project created',
          details: 'Initial warehouse roof segment established.',
        },
        {
          id: 'h-2',
          timestamp: now,
          action: 'Auto-layout completed',
          details: `Placed ${p1Panels.length} panels (${((p1Panels.length * p1Panel.wattageW) / 1000).toFixed(1)} kWp).`,
        },
      ],
    },
    {
      id: 'proj-apex-mill',
      name: 'Apex Spinning Hall Roof',
      customerId: customers[1].id,
      buildingType: 'Factory',
      status: 'Active',
      favorite: true,
      locationName: 'Sundar Industrial Estate, Lahore',
      center: p2Center,
      zoom: 19,
      createdAt: '2026-11-28T11:00:00Z',
      updatedAt: now,
      roofs: [p2Roof],
      keepouts: [],
      panelGroups: [{id: 'grp-default', name: 'Main Array', color: '#2563eb'}],
      panels: p2Panels,
      electrical: {assignments: p2Assignments, systemVoltagePreference: 1000},
      climate: p2Climate,
      losses: {
        shadingPct: 2.0,
        soilingPct: 4.5,
        lidPct: 1.5,
        mismatchPct: 1.5,
        dcWiringPct: 1.5,
        acWiringPct: 1.1,
        availabilityPct: 1.0,
        albedo: 0.22,
      },
      currency: DEFAULT_CURRENCY,
      exchangeRateUsed: DEFAULT_USD_TO_PKR_RATE,
      tariffPkrPerKwh: convertUsdRateToPkr(0.15, DEFAULT_USD_TO_PKR_RATE),
      mountingId: equipment.accessories[0].id,
      notes: 'Consider quarterly water cleaning schedule due to industrial dust soiling.',
      history: [
        {
          id: 'h-21',
          timestamp: '2026-11-28T11:00:00Z',
          action: 'Project created',
          details: 'Industrial shed rooftop assessment initialized.',
        },
      ],
    },
    {
      id: 'proj-meridian',
      name: 'Meridian Cold Storage Phase 1',
      customerId: customers[2].id,
      buildingType: 'Cold Storage',
      status: 'Completed',
      favorite: false,
      locationName: '1500 W 12th St, Kansas City, MO',
      center: p3Center,
      zoom: 19,
      createdAt: '2026-09-22T15:40:00Z',
      updatedAt: now,
      roofs: [p3Roof],
      keepouts: [],
      panelGroups: [{id: 'grp-default', name: 'North Deck', color: '#2563eb'}],
      panels: p3Panels,
      electrical: {assignments: p3Assignments, systemVoltagePreference: 1000},
      climate: p3Climate,
      losses: {
        shadingPct: 1.8,
        soilingPct: 2.0,
        lidPct: 1.0,
        mismatchPct: 1.2,
        dcWiringPct: 1.3,
        acWiringPct: 0.9,
        availabilityPct: 0.8,
        albedo: 0.3,
      },
      currency: DEFAULT_CURRENCY,
      exchangeRateUsed: DEFAULT_USD_TO_PKR_RATE,
      tariffPkrPerKwh: convertUsdRateToPkr(0.11, DEFAULT_USD_TO_PKR_RATE),
      mountingId: equipment.accessories[1].id,
      notes: 'Ballasted non-penetrating layout verified for flat membrane roof.',
      history: [
        {
          id: 'h-31',
          timestamp: '2026-09-22T15:40:00Z',
          action: 'Project completed',
          details: 'Commercial proposal PDF exported for client review.',
        },
      ],
    },
  ];

  return {customers, projects, equipment};
}

export function loadWorkspaceData(): {
  projects: SolarProject[];
  customers: Customer[];
  equipment: EquipmentLibrary;
  migrationNotice?: CurrencyMigrationSummary;
} {
  try {
    const rawP = localStorage.getItem(STORAGE_KEYS.projects);
    const rawC = localStorage.getItem(STORAGE_KEYS.customers);
    const rawE = localStorage.getItem(STORAGE_KEYS.equipment);

    if (rawP && rawC && rawE) {
      const parsedProjects = JSON.parse(rawP) as unknown[];
      const customers = JSON.parse(rawC) as Customer[];
      const parsedEquipment = JSON.parse(rawE) as Record<string, unknown>;
      if (
        Array.isArray(parsedProjects) &&
        Array.isArray(customers) &&
        Array.isArray(parsedEquipment?.panels) &&
        parsedEquipment.panels.length > 0 &&
        Array.isArray(parsedEquipment?.inverters) &&
        Array.isArray(parsedEquipment?.cables) &&
        Array.isArray(parsedEquipment?.accessories)
      ) {
        const activeRate = getStoredUsdToPkrRate();
        const {projects, equipment, summary} = migrateWorkspaceToPkr(
          parsedProjects,
          parsedEquipment,
          activeRate
        );
        if (summary.migrated) {
          let backupSaved = false;
          try {
            if (!localStorage.getItem(STORAGE_KEYS.legacyUsdBackup)) {
              const snapshot: FullBackupPayload = {
                app: 'Shahid Electrical Solar Energy',
                exportedAt: summary.migratedAt,
                version: 1,
                currency: 'USD',
                usdToPkrRateUsed: activeRate,
                projects: parsedProjects as SolarProject[],
                customers,
                equipment: parsedEquipment as unknown as EquipmentLibrary,
              };
              localStorage.setItem(STORAGE_KEYS.legacyUsdBackup, JSON.stringify(snapshot));
            }
            backupSaved = true;
          } catch {
            backupSaved = false;
          }
          // Save converted PKR values only after attempting the read-only safety snapshot
          saveProjects(projects);
          saveEquipment(equipment);
          return {
            projects,
            customers,
            equipment,
            migrationNotice: {...summary, backupSaved},
          };
        }
        return {projects, customers, equipment};
      }
    }
  } catch {
    // Fallback to initial seed data if localStorage is unavailable or malformed
  }

  const seeded = createSampleData();
  saveProjects(seeded.projects);
  saveCustomers(seeded.customers);
  saveEquipment(seeded.equipment);
  return seeded;
}

export function saveProjects(projects: SolarProject[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify(projects));
    return true;
  } catch (err) {
    console.warn('Could not persist projects to localStorage:', err);
    return false;
  }
}

export function saveCustomers(customers: Customer[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(customers));
    return true;
  } catch (err) {
    console.warn('Could not persist customers to localStorage:', err);
    return false;
  }
}

export function saveEquipment(equipment: EquipmentLibrary): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.equipment, JSON.stringify(equipment));
    return true;
  } catch (err) {
    console.warn('Could not persist equipment to localStorage:', err);
    return false;
  }
}

export function exportFullBackupJson(
  projects: SolarProject[],
  customers: Customer[],
  equipment: EquipmentLibrary
): void {
  const payload: FullBackupPayload = {
    app: 'Shahid Electrical Solar Energy',
    exportedAt: new Date().toISOString(),
    version: 2,
    currency: DEFAULT_CURRENCY,
    usdToPkrRateUsed: getStoredUsdToPkrRate(),
    projects,
    customers,
    equipment,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `my-solar-designer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function exportProjectsCsv(projects: SolarProject[], customers: Customer[]): void {
  const header = [
    'Project Name',
    'Customer',
    'Building Type',
    'Status',
    'Location',
    'Panels',
    'DC Capacity (kWp)',
    'Updated At',
  ];
  const rows = projects.map((p) => {
    const cust = customers.find((c) => c.id === p.customerId);
    const dcKw = p.panels.reduce((s, pn) => s + pn.wattageW, 0) / 1000;
    return [
      p.name,
      cust?.companyName ?? '',
      p.buildingType,
      p.status,
      p.locationName,
      String(p.panels.length),
      dcKw.toFixed(2),
      p.updatedAt.slice(0, 10),
    ].map((cell) => `"${String(cell).replaceAll('"', '""')}"`);
  });
  const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `my-solar-designer-projects-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function getStoredPinHash(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.pin);
  } catch {
    return null;
  }
}
