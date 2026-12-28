export type ProjectStatus = 'Active' | 'Draft' | 'Completed' | 'Archived';

export type BuildingType =
  | 'Warehouse'
  | 'Factory'
  | 'Industrial Building'
  | 'Commercial Rooftop'
  | 'Cold Storage'
  | 'Retail Plaza'
  | 'Other';

export type PanelOrientation = 'landscape' | 'portrait';

export type AlignmentMode = 'left' | 'center' | 'right';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Point2D {
  x: number; // meters East from anchor
  y: number; // meters North from anchor
}

export interface Customer {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  notes: string;
  createdAt: string;
}

export interface SolarPanelSpec {
  id: string;
  brand: string;
  model: string;
  wattageW: number; // Pmax (W)
  widthMm: number; // shorter physical side typically, width when portrait
  heightMm: number; // longer physical side typically, height when portrait
  thicknessMm: number;
  efficiencyPct: number;
  vocV: number; // Open circuit voltage STC
  vmpV: number; // Max power voltage STC
  iscA: number; // Short circuit current STC
  impA: number; // Max power current STC
  tempCoeffVocPct: number; // e.g. -0.27 %/°C
  tempCoeffVmpPct: number; // e.g. -0.34 %/°C
  tempCoeffPmaxPct: number; // e.g. -0.35 %/°C
  noctC: number; // Nominal operating cell temperature, e.g. 45°C
  maxSystemVoltageV: number; // 1000 or 1500
  pricePkr: number;
  conversionRateUsed?: number;
  weightKg: number;
  notes: string;
}

export interface InverterSpec {
  id: string;
  brand: string;
  model: string;
  type: 'on-grid' | 'hybrid';
  ratedAcPowerKw: number;
  maxDcPowerKw: number;
  maxDcVoltageV: number;
  mpptMinVoltageV: number;
  mpptMaxVoltageV: number;
  nominalDcVoltageV: number;
  mpptCount: number;
  stringsPerMppt: number;
  maxInputCurrentPerMpptA: number;
  maxIscPerMpptA: number;
  phases: 1 | 3;
  acOutputVoltageV: number;
  maxAcCurrentA: number;
  maxEfficiencyPct: number;
  euroEfficiencyPct: number;
  pricePkr: number;
  conversionRateUsed?: number;
  dimensionsMm: string;
  notes: string;
}

export interface CableSpec {
  id: string;
  brand: string;
  model: string;
  category: 'dc-cable' | 'ac-cable';
  conductorMaterial: 'copper' | 'aluminum';
  crossSectionMm2: number;
  maxCurrentA: number;
  voltageRatingV: number;
  insulation: string;
  pricePerMeterPkr: number;
  conversionRateUsed?: number;
  notes: string;
}

export interface AccessorySpec {
  id: string;
  brand: string;
  model: string;
  category: 'mounting' | 'accessory';
  unit: string;
  specSummary: string;
  pricePkr: number;
  conversionRateUsed?: number;
  notes: string;
}

export interface EquipmentLibrary {
  panels: SolarPanelSpec[];
  inverters: InverterSpec[];
  cables: CableSpec[];
  accessories: AccessorySpec[];
}

export interface PanelLayoutRules {
  panelId: string;
  customWattageW?: number;
  customWidthMm?: number;
  customHeightMm?: number;
  orientation: PanelOrientation;
  rowSpacingM: number;
  moduleSpacingM: number;
  setbackM: number;
  azimuthDeg: number; // 0=North, 90=East, 180=South, 270=West
  tiltDeg: number;
  rackingType: 'Fixed Tilt Racking' | 'Flush Roof Mount' | 'East-West Ballasted';
  heightM: number;
  alignment: AlignmentMode;
}

export interface RoofSection {
  id: string;
  name: string;
  points: LatLng[]; // Polygon vertices
  rules: PanelLayoutRules;
  visible: boolean;
}

export interface KeepoutZone {
  id: string;
  name: string;
  roofId?: string; // optional association, geometric subtraction applies globally inside roof
  points: LatLng[];
  heightM: number;
  setbackM: number;
}

export interface PanelGroup {
  id: string;
  name: string;
  color: string;
}

export interface PlacedPanel {
  id: string;
  roofId: string;
  groupId: string;
  center: LatLng;
  widthM: number; // horizontal dimension in local panel frame (East-West when azimuth=180)
  heightM: number; // vertical dimension in local panel frame (North-South when azimuth=180)
  rotationDeg: number; // clockwise from North (panel facing direction azimuth)
  wattageW: number;
  panelId: string;
  orientation: PanelOrientation;
  isManual?: boolean;
}

export interface InverterAssignment {
  id: string;
  inverterId: string;
  label: string;
  modulesPerString: number;
  stringCount: number;
  dcCableId: string;
  dcCableLengthM: number; // one-way length from array to inverter
  acCableId: string;
  acCableLengthM: number; // one-way length from inverter to MDB
}

export interface SiteClimateConfig {
  minTempC: number;
  maxTempC: number;
  avgTempC: number;
  source: 'nasa-power' | 'estimated' | 'manual';
  monthlyGhiKwhM2Day: number[]; // 12 values Jan..Dec
  monthlyTempC: number[]; // 12 values Jan..Dec
  lastFetchedAt?: string;
}

export interface LossFactors {
  shadingPct: number;
  soilingPct: number;
  lidPct: number;
  mismatchPct: number;
  dcWiringPct: number;
  acWiringPct: number;
  availabilityPct: number;
  albedo: number;
}

export interface ElectricalConfig {
  assignments: InverterAssignment[];
  systemVoltagePreference: 1000 | 1500;
}

export interface ProjectHistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  details: string;
}

export interface SolarProject {
  id: string;
  name: string;
  customerId: string;
  buildingType: BuildingType;
  status: ProjectStatus;
  favorite: boolean;
  locationName: string;
  center: LatLng;
  zoom: number;
  createdAt: string;
  updatedAt: string;
  roofs: RoofSection[];
  keepouts: KeepoutZone[];
  panelGroups: PanelGroup[];
  panels: PlacedPanel[];
  electrical: ElectricalConfig;
  climate: SiteClimateConfig;
  losses: LossFactors;
  currency?: 'PKR' | 'USD';
  exchangeRateUsed?: number;
  tariffPkrPerKwh: number;
  mountingId: string;
  notes: string;
  history: ProjectHistoryEntry[];
}

export interface MonthlySimulationPoint {
  month: string;
  ghiKwhM2Day: number;
  poaKwhM2Day: number;
  tempC: number;
  cellTempC: number;
  thermalLossPct: number;
  energyKwh: number;
  specificYield: number;
}

export interface SimulationResult {
  monthly: MonthlySimulationPoint[];
  annualEnergyKwh: number;
  specificYieldKwhKwp: number;
  performanceRatioPct: number;
  avgThermalLossPct: number;
  totalSystemLossPct: number;
  co2OffsetTonsPerYear: number;
  estimatedAnnualSavingsPkr: number;
  dataSourceLabel: string;
  isMeasured: false;
  lossBreakdown: {
    label: string;
    pct: number;
  }[];
}
