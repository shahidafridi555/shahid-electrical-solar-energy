import {
  CableSpec,
  InverterAssignment,
  InverterSpec,
  SiteClimateConfig,
  SolarPanelSpec,
} from '../types/solar';

// Resistivity at 70°C conductor operating temperature (Ohm·mm²/m)
const RHO_COPPER_70C = 0.0214;
const RHO_ALUMINUM_70C = 0.0343;

export type ValidationSeverity = 'pass' | 'warning' | 'error';

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  message: string;
}

export interface StringingAnalysis {
  assignmentId: string;
  label: string;
  inverter: InverterSpec;
  panel: SolarPanelSpec;
  dcCable?: CableSpec;
  acCable?: CableSpec;
  totalAssignedModules: number;
  assignedDcKw: number;
  dcAcRatio: number;
  vocMaxColdV: number;
  vocStringMaxV: number;
  vmpMinHotV: number;
  vmpMaxColdV: number;
  vmpStringMinV: number;
  vmpStringMaxColdV: number;
  vmpStringStcV: number;
  minModulesPerString: number;
  maxModulesPerStringVoc: number;
  maxModulesPerStringMppt: number;
  recommendedMaxPanelsPower: number;
  stringsPerMpptUsed: number;
  operatingCurrentPerMpptA: number;
  iscPerMpptA: number;
  dcVoltageDropV: number;
  dcVoltageDropPct: number;
  dcPowerLossW: number;
  acVoltageDropV: number;
  acVoltageDropPct: number;
  acPowerLossW: number;
  recommendedAcBreakerA: number;
  mpptAllocations: {mpptIndex: number; strings: number; modules: number; currentA: number}[];
  issues: ValidationIssue[];
  status: ValidationSeverity;
}

export interface SystemElectricalSummary {
  totalPanels: number;
  totalDcKw: number;
  totalAcKw: number;
  overallDcAcRatio: number;
  totalAssignedPanels: number;
  unassignedPanels: number;
  totalStrings: number;
  totalOhmicDcLossPct: number;
  totalOhmicAcLossPct: number;
  analyses: StringingAnalysis[];
  overallStatus: ValidationSeverity;
}

/**
 * Calculate temperature-dependent electrical limits and validation for a single inverter assignment.
 * Uses IEC 62548 / standard PV string sizing formulas:
 *  - Voc(T_min) = Voc_stc * (1 + (beta_Voc/100) * (T_min - 25))
 *  - T_cell_max = T_max + 25°C (conservative rooftop module operating rise above ambient)
 *  - Vmp(T_cell_max) = Vmp_stc * (1 + (beta_Vmp/100) * (T_cell_max - 25))
 */
export function analyzeInverterAssignment(
  assignment: InverterAssignment,
  inverter: InverterSpec,
  panel: SolarPanelSpec,
  climate: SiteClimateConfig,
  dcCable?: CableSpec,
  acCable?: CableSpec
): StringingAnalysis {
  const tMin = climate.minTempC;
  const tMax = climate.maxTempC;
  const tCellHot = tMax + 25; // rooftop cell temperature under peak irradiance

  const vocMaxColdV = panel.vocV * (1 + (panel.tempCoeffVocPct / 100) * (tMin - 25));
  const vmpMinHotV = panel.vmpV * (1 + (panel.tempCoeffVmpPct / 100) * (tCellHot - 25));
  const vmpMaxColdV = panel.vmpV * (1 + (panel.tempCoeffVmpPct / 100) * (tMin - 25));

  const vocStringMaxV = vocMaxColdV * assignment.modulesPerString;
  const vmpStringMinV = vmpMinHotV * assignment.modulesPerString;
  const vmpStringMaxColdV = vmpMaxColdV * assignment.modulesPerString;
  const vmpStringStcV = panel.vmpV * assignment.modulesPerString;

  const sysMaxLimit = Math.min(inverter.maxDcVoltageV, panel.maxSystemVoltageV);
  const maxModulesPerStringVoc = Math.max(1, Math.floor(sysMaxLimit / Math.max(1, vocMaxColdV)));
  const maxModulesPerStringMppt = Math.max(
    1,
    Math.floor(inverter.mpptMaxVoltageV / Math.max(1, vmpMaxColdV))
  );
  const minModulesPerString = Math.max(
    1,
    Math.ceil(inverter.mpptMinVoltageV / Math.max(1, vmpMinHotV))
  );

  const recommendedMaxPanelsPower = Math.floor(
    (inverter.maxDcPowerKw * 1000) / Math.max(1, panel.wattageW)
  );

  const totalAssignedModules = assignment.modulesPerString * assignment.stringCount;
  const assignedDcKw = (totalAssignedModules * panel.wattageW) / 1000;
  const dcAcRatio =
    inverter.ratedAcPowerKw > 0 ? assignedDcKw / inverter.ratedAcPowerKw : 0;

  // Distribute strings across available MPPTs evenly
  const mpptAllocations: {
    mpptIndex: number;
    strings: number;
    modules: number;
    currentA: number;
  }[] = [];
  const base = Math.floor(assignment.stringCount / Math.max(1, inverter.mpptCount));
  const rem = assignment.stringCount % Math.max(1, inverter.mpptCount);
  let maxStringsOnOneMppt = 0;

  for (let i = 0; i < inverter.mpptCount; i++) {
    const stringsOnMppt = base + (i < rem ? 1 : 0);
    if (stringsOnMppt > maxStringsOnOneMppt) maxStringsOnOneMppt = stringsOnMppt;
    mpptAllocations.push({
      mpptIndex: i + 1,
      strings: stringsOnMppt,
      modules: stringsOnMppt * assignment.modulesPerString,
      currentA: stringsOnMppt * panel.impA,
    });
  }

  const operatingCurrentPerMpptA = maxStringsOnOneMppt * panel.impA;
  const iscPerMpptA = maxStringsOnOneMppt * panel.iscA;

  // DC cable voltage drop (single string 2-wire round-trip: Vd = 2 * L * I * rho / A)
  const dcRho =
    dcCable?.conductorMaterial === 'aluminum' ? RHO_ALUMINUM_70C : RHO_COPPER_70C;
  const dcAreaMm2 = Math.max(1.5, dcCable?.crossSectionMm2 ?? 6);
  const dcLen = Math.max(0, assignment.dcCableLengthM);
  const dcVoltageDropV = (2 * dcLen * panel.impA * dcRho) / dcAreaMm2;
  const dcVoltageDropPct =
    vmpStringStcV > 0 ? (dcVoltageDropV / vmpStringStcV) * 100 : 0;
  const dcPowerLossW = dcVoltageDropV * panel.impA * assignment.stringCount;

  // AC cable voltage drop (3-phase: sqrt(3) * L * I * rho / A; 1-phase: 2 * L * I * rho / A)
  const acRho =
    acCable?.conductorMaterial === 'aluminum' ? RHO_ALUMINUM_70C : RHO_COPPER_70C;
  const acAreaMm2 = Math.max(2.5, acCable?.crossSectionMm2 ?? 35);
  const acLen = Math.max(0, assignment.acCableLengthM);
  const acNominalCurrent =
    inverter.phases === 3
      ? (inverter.ratedAcPowerKw * 1000) / (Math.sqrt(3) * inverter.acOutputVoltageV * 0.99)
      : (inverter.ratedAcPowerKw * 1000) / (inverter.acOutputVoltageV * 0.99);
  const acFactor = inverter.phases === 3 ? Math.sqrt(3) : 2;
  const acVoltageDropV = (acFactor * acLen * acNominalCurrent * acRho) / acAreaMm2;
  const acVoltageDropPct =
    inverter.acOutputVoltageV > 0 ? (acVoltageDropV / inverter.acOutputVoltageV) * 100 : 0;
  const acPowerLossW =
    (inverter.phases === 3 ? 3 : 2) *
    acNominalCurrent *
    acNominalCurrent *
    ((acLen * acRho) / acAreaMm2);

  // Standard breaker recommendation (125% continuous current rule, next IEC step)
  const stdBreakers = [16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 630, 800, 1000];
  const minBreaker = inverter.maxAcCurrentA * 1.25;
  const recommendedAcBreakerA =
    stdBreakers.find((b) => b >= minBreaker) ?? Math.ceil(minBreaker / 50) * 50;

  // Engineering validation checks
  const issues: ValidationIssue[] = [];

  if (vocStringMaxV > sysMaxLimit) {
    issues.push({
      severity: 'error',
      code: 'VOC_OVER',
      message: `Cold-weather Voc (${vocStringMaxV.toFixed(0)} V at ${tMin}°C) exceeds limit (${sysMaxLimit} V). Reduce modules per string to ≤ ${maxModulesPerStringVoc}.`,
    });
  } else if (vocStringMaxV > sysMaxLimit * 0.95) {
    issues.push({
      severity: 'warning',
      code: 'VOC_NEAR',
      message: `Cold-weather Voc (${vocStringMaxV.toFixed(0)} V) is within 5% of max DC voltage (${sysMaxLimit} V). Verify site record minimum temperature.`,
    });
  }

  if (vmpStringMinV < inverter.mpptMinVoltageV) {
    issues.push({
      severity: 'error',
      code: 'VMP_LOW',
      message: `Hot-weather Vmp (${vmpStringMinV.toFixed(0)} V) drops below MPPT min (${inverter.mpptMinVoltageV} V). Increase modules per string to ≥ ${minModulesPerString}.`,
    });
  }

  if (vmpStringMaxColdV > inverter.mpptMaxVoltageV) {
    issues.push({
      severity: 'warning',
      code: 'VMP_HIGH',
      message: `Cold-weather Vmp (${vmpStringMaxColdV.toFixed(0)} V at ${tMin}°C) exceeds MPPT upper range (${inverter.mpptMaxVoltageV} V); verify operating window (max ${maxModulesPerStringMppt} mods/string for MPPT).`,
    });
  } else if (vmpStringStcV > inverter.mpptMaxVoltageV) {
    issues.push({
      severity: 'warning',
      code: 'VMP_HIGH_STC',
      message: `STC string Vmp (${vmpStringStcV.toFixed(0)} V) exceeds MPPT upper range (${inverter.mpptMaxVoltageV} V).`,
    });
  }

  if (maxStringsOnOneMppt > inverter.stringsPerMppt) {
    issues.push({
      severity: 'error',
      code: 'STRINGS_MPPT',
      message: `${maxStringsOnOneMppt} strings allocated to one MPPT (max ${inverter.stringsPerMppt} inputs/MPPT).`,
    });
  }

  if (operatingCurrentPerMpptA > inverter.maxInputCurrentPerMpptA) {
    issues.push({
      severity: 'warning',
      code: 'IMP_CLIP',
      message: `MPPT current (${operatingCurrentPerMpptA.toFixed(1)} A) exceeds max usable input (${inverter.maxInputCurrentPerMpptA} A); current clipping may occur.`,
    });
  }

  if (iscPerMpptA > inverter.maxIscPerMpptA) {
    issues.push({
      severity: 'error',
      code: 'ISC_OVER',
      message: `MPPT short-circuit current Isc (${iscPerMpptA.toFixed(1)} A) exceeds inverter limit (${inverter.maxIscPerMpptA} A).`,
    });
  }

  if (dcAcRatio > 1.55) {
    issues.push({
      severity: 'error',
      code: 'DCAC_HIGH',
      message: `DC/AC ratio (${dcAcRatio.toFixed(2)}) exceeds 1.55. Add inverter capacity or reduce assigned strings.`,
    });
  } else if (dcAcRatio > 1.35) {
    issues.push({
      severity: 'warning',
      code: 'DCAC_CLIP',
      message: `DC/AC ratio (${dcAcRatio.toFixed(2)}) is elevated (>1.35); moderate inverter clipping expected during peak sun.`,
    });
  } else if (dcAcRatio > 0 && dcAcRatio < 0.85) {
    issues.push({
      severity: 'warning',
      code: 'DCAC_LOW',
      message: `DC/AC ratio (${dcAcRatio.toFixed(2)}) is under-loaded (<0.85); consider a smaller inverter for efficiency.`,
    });
  }

  if (dcCable && panel.iscA * 1.25 > dcCable.maxCurrentA) {
    issues.push({
      severity: 'error',
      code: 'DC_AMP',
      message: `String short-circuit current (125% × Isc = ${(panel.iscA * 1.25).toFixed(1)} A) exceeds DC cable ampacity (${dcCable.maxCurrentA} A).`,
    });
  }
  if (dcCable && vocStringMaxV > dcCable.voltageRatingV) {
    issues.push({
      severity: 'error',
      code: 'DC_VOLT_RATE',
      message: `Cold-weather string Voc (${vocStringMaxV.toFixed(0)} V) exceeds DC cable voltage rating (${dcCable.voltageRatingV} V).`,
    });
  }
  if (dcVoltageDropPct > 2.0) {
    issues.push({
      severity: 'error',
      code: 'DC_VD',
      message: `DC cable voltage drop (${dcVoltageDropPct.toFixed(2)}%) exceeds 2.0% limit. Increase cross-section.`,
    });
  } else if (dcVoltageDropPct > 1.5) {
    issues.push({
      severity: 'warning',
      code: 'DC_VD_WARN',
      message: `DC cable voltage drop (${dcVoltageDropPct.toFixed(2)}%) exceeds 1.5% recommended commercial target.`,
    });
  }

  if (acCable && acNominalCurrent > acCable.maxCurrentA) {
    issues.push({
      severity: 'error',
      code: 'AC_AMP',
      message: `Inverter AC current (${acNominalCurrent.toFixed(1)} A) exceeds AC cable ampacity (${acCable.maxCurrentA} A).`,
    });
  }
  if (acVoltageDropPct > 2.5) {
    issues.push({
      severity: 'error',
      code: 'AC_VD',
      message: `AC voltage drop (${acVoltageDropPct.toFixed(2)}%) exceeds 2.5% limit. Upgrade AC cable.`,
    });
  } else if (acVoltageDropPct > 2.0) {
    issues.push({
      severity: 'warning',
      code: 'AC_VD_WARN',
      message: `AC voltage drop (${acVoltageDropPct.toFixed(2)}%) exceeds 2.0% recommended target.`,
    });
  }

  let status: ValidationSeverity = 'pass';
  if (issues.some((i) => i.severity === 'error')) status = 'error';
  else if (issues.some((i) => i.severity === 'warning')) status = 'warning';

  return {
    assignmentId: assignment.id,
    label: assignment.label,
    inverter,
    panel,
    dcCable,
    acCable,
    totalAssignedModules,
    assignedDcKw,
    dcAcRatio,
    vocMaxColdV,
    vocStringMaxV,
    vmpMinHotV,
    vmpMaxColdV,
    vmpStringMinV,
    vmpStringMaxColdV,
    vmpStringStcV,
    minModulesPerString,
    maxModulesPerStringVoc,
    maxModulesPerStringMppt,
    recommendedMaxPanelsPower,
    stringsPerMpptUsed: maxStringsOnOneMppt,
    operatingCurrentPerMpptA,
    iscPerMpptA,
    dcVoltageDropV,
    dcVoltageDropPct,
    dcPowerLossW,
    acVoltageDropV,
    acVoltageDropPct,
    acPowerLossW,
    recommendedAcBreakerA,
    mpptAllocations,
    issues,
    status,
  };
}

/**
 * Summarize full system electrical metrics across all inverter assignments.
 */
export function summarizeSystemElectrical(
  totalPanels: number,
  totalDcKw: number,
  assignments: InverterAssignment[],
  inverters: InverterSpec[],
  defaultPanel: SolarPanelSpec,
  cables: CableSpec[],
  climate: SiteClimateConfig
): SystemElectricalSummary {
  const analyses: StringingAnalysis[] = [];
  let totalAcKw = 0;
  let totalAssignedPanels = 0;
  let totalStrings = 0;
  let totalDcLossW = 0;
  let totalAcLossW = 0;

  for (const a of assignments) {
    const inv = inverters.find((i) => i.id === a.inverterId) ?? inverters[0];
    if (!inv) continue;
    const dcCable = cables.find((c) => c.id === a.dcCableId);
    const acCable = cables.find((c) => c.id === a.acCableId);
    const analysis = analyzeInverterAssignment(a, inv, defaultPanel, climate, dcCable, acCable);
    analyses.push(analysis);
    totalAcKw += inv.ratedAcPowerKw;
    totalAssignedPanels += analysis.totalAssignedModules;
    totalStrings += a.stringCount;
    totalDcLossW += analysis.dcPowerLossW;
    totalAcLossW += analysis.acPowerLossW;
  }

  const assignedDcW = totalAssignedPanels * defaultPanel.wattageW;
  const totalOhmicDcLossPct = assignedDcW > 0 ? (totalDcLossW / assignedDcW) * 100 : 0;
  const totalOhmicAcLossPct = totalAcKw > 0 ? (totalAcLossW / (totalAcKw * 1000)) * 100 : 0;
  const overallDcAcRatio = totalAcKw > 0 ? totalDcKw / totalAcKw : 0;
  const unassignedPanels = totalPanels - totalAssignedPanels;

  let overallStatus: ValidationSeverity = 'pass';
  if (analyses.some((a) => a.status === 'error')) overallStatus = 'error';
  else if (analyses.some((a) => a.status === 'warning') || unassignedPanels !== 0) {
    overallStatus = 'warning';
  }

  return {
    totalPanels,
    totalDcKw,
    totalAcKw,
    overallDcAcRatio,
    totalAssignedPanels,
    unassignedPanels,
    totalStrings,
    totalOhmicDcLossPct,
    totalOhmicAcLossPct,
    analyses,
    overallStatus,
  };
}

/**
 * QuickString: automatically select optimal inverter count and safe string configuration
 * for the given panel count, inverter spec, panel spec, and site temperature limits.
 */
export function autoConfigureQuickString(
  totalPanels: number,
  inverter: InverterSpec,
  panel: SolarPanelSpec,
  climate: SiteClimateConfig,
  cables: CableSpec[],
  targetDcAcRatio: number = 1.2
): InverterAssignment[] {
  if (totalPanels <= 0) return [];
  const totalDcKw = (totalPanels * panel.wattageW) / 1000;
  const safeRatio = Math.max(0.5, Math.min(1.6, targetDcAcRatio || 1.2));
  const inverterCount = Math.max(
    1,
    Math.ceil(totalDcKw / (inverter.ratedAcPowerKw * safeRatio))
  );

  // Safe voltage-limited string length (check Voc at T_min and Vmp at both T_min and T_cell_hot)
  const tMin = climate.minTempC;
  const vocMaxColdV = panel.vocV * (1 + (panel.tempCoeffVocPct / 100) * (tMin - 25));
  const vmpMaxColdV = panel.vmpV * (1 + (panel.tempCoeffVmpPct / 100) * (tMin - 25));
  const vmpMinHotV = panel.vmpV * (1 + (panel.tempCoeffVmpPct / 100) * (climate.maxTempC + 25 - 25));
  const sysMaxLimit = Math.min(inverter.maxDcVoltageV, panel.maxSystemVoltageV);
  const maxByVoc = Math.max(1, Math.floor((sysMaxLimit * 0.96) / Math.max(1, vocMaxColdV)));
  const idealByNominal = Math.round(inverter.nominalDcVoltageV / Math.max(1, panel.vmpV));
  const minByMppt = Math.max(
    1,
    Math.ceil(inverter.mpptMinVoltageV / Math.max(1, vmpMinHotV))
  );
  const maxByMppt = Math.max(1, Math.floor(inverter.mpptMaxVoltageV / Math.max(1, vmpMaxColdV)));

  const safeModulesPerString = Math.max(
    minByMppt,
    Math.min(maxByVoc, maxByMppt, Math.max(idealByNominal, minByMppt))
  );

  const dcCable =
    cables.find((c) => c.category === 'dc-cable' && c.crossSectionMm2 >= 6) ??
    cables.find((c) => c.category === 'dc-cable');

  // Choose AC cable with sufficient ampacity
  const reqAcA = inverter.maxAcCurrentA * 1.1;
  const acCandidates = cables
    .filter((c) => c.category === 'ac-cable')
    .sort((a, b) => a.crossSectionMm2 - b.crossSectionMm2);
  const acCable =
    acCandidates.find((c) => c.maxCurrentA >= reqAcA) ??
    acCandidates[acCandidates.length - 1];

  const basePanelsPerInv = Math.floor(totalPanels / inverterCount);
  const maxStringsAllowed = inverter.mpptCount * inverter.stringsPerMppt;
  const assignments: InverterAssignment[] = [];

  for (let i = 0; i < inverterCount; i++) {
    const isLast = i === inverterCount - 1;
    const assignedCount = isLast
      ? totalPanels - basePanelsPerInv * (inverterCount - 1)
      : basePanelsPerInv;
    const rawStrings = Math.max(1, Math.round(assignedCount / safeModulesPerString));
    const stringCount = Math.min(maxStringsAllowed, rawStrings);

    assignments.push({
      id: `inv-assign-${Date.now()}-${i}`,
      inverterId: inverter.id,
      label: `INV-${i + 1}`,
      modulesPerString: safeModulesPerString,
      stringCount,
      dcCableId: dcCable?.id ?? '',
      dcCableLengthM: 35,
      acCableId: acCable?.id ?? '',
      acCableLengthM: 25,
    });
  }

  return assignments;
}
