import {
  LossFactors,
  MonthlySimulationPoint,
  SimulationResult,
  SiteClimateConfig,
  SolarPanelSpec,
} from '../types/solar';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MID_DAY_OF_YEAR = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
const DEG_TO_RAD = Math.PI / 180;

/**
 * Fallback latitude-based clear-sky monthly GHI & ambient temperature model
 * (used only when offline or NASA POWER API is unreachable). Clearly labeled as estimated.
 */
export function estimateClimateFromLatitude(lat: number): SiteClimateConfig {
  const absLat = Math.abs(lat);
  const isNorth = lat >= 0;
  const monthlyGhiKwhM2Day: number[] = [];
  const monthlyTempC: number[] = [];

  for (let m = 0; m < 12; m++) {
    const doy = MID_DAY_OF_YEAR[m];
    const decl = 23.45 * Math.sin((360 / 365) * (doy - 81) * DEG_TO_RAD) * DEG_TO_RAD;
    const latRad = lat * DEG_TO_RAD;
    const cosWs = Math.max(-0.99, Math.min(0.99, -Math.tan(latRad) * Math.tan(decl)));
    const ws = Math.acos(cosWs);
    // Daily extraterrestrial irradiation (kWh/m²/day)
    const dr = 1 + 0.033 * Math.cos(((2 * Math.PI) / 365) * doy);
    const ra =
      ((24 * 60) / Math.PI) *
      0.082 *
      dr *
      (ws * Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.sin(ws));
    const raKwh = ra / 3.6;
    // Clearness index ~0.58 near subtropical belt, slightly lower near high latitudes/equator
    const kt = absLat > 45 ? 0.48 : absLat > 18 && absLat < 36 ? 0.62 : 0.54;
    monthlyGhiKwhM2Day.push(Number(Math.max(1.2, raKwh * kt).toFixed(2)));

    // Simple seasonal ambient temperature profile
    const baseTemp = Math.max(4, 30 - absLat * 0.46);
    const seasonAmp = Math.min(14, absLat * 0.3);
    const phase = isNorth ? m - 6.5 : m - 0.5;
    monthlyTempC.push(Number((baseTemp + seasonAmp * Math.cos((phase / 6) * Math.PI)).toFixed(1)));
  }

  const minTempC = Number((Math.min(...monthlyTempC) - 8).toFixed(1));
  const maxTempC = Number((Math.max(...monthlyTempC) + 8).toFixed(1));
  const avgTempC = Number((monthlyTempC.reduce((a, b) => a + b, 0) / 12).toFixed(1));

  return {
    minTempC,
    maxTempC,
    avgTempC,
    source: 'estimated',
    monthlyGhiKwhM2Day,
    monthlyTempC,
  };
}

/**
 * Fetch real monthly solar irradiance (GHI) and temperature climatology from NASA POWER API.
 * Free, open, CORS-enabled, no API key required.
 */
export async function fetchNasaPowerClimate(
  lat: number,
  lng: number
): Promise<SiteClimateConfig> {
  const url =
    `https://power.larc.nasa.gov/api/temporal/climatology/point` +
    `?parameters=ALLSKY_SFC_SW_DWN,T2M,T2M_MAX,T2M_MIN` +
    `&community=RE&longitude=${lng.toFixed(4)}&latitude=${lat.toFixed(4)}&format=JSON`;

  const response = await fetch(url, {signal: AbortSignal.timeout(10000)});
  if (!response.ok) {
    throw new Error(`NASA POWER returned HTTP ${response.status}`);
  }
  const data = await response.json();
  const params = data?.properties?.parameter;
  if (!params?.ALLSKY_SFC_SW_DWN || !params?.T2M) {
    throw new Error('NASA POWER response missing solar parameters');
  }

  const monthKeys = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const fallback = estimateClimateFromLatitude(lat);
  const cleanVal = (raw: unknown, defVal: number, minValid: number) => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= -100 || num < minValid) return defVal;
    return num;
  };
  const ghi = monthKeys.map((k, idx) =>
    cleanVal(params.ALLSKY_SFC_SW_DWN[k], fallback.monthlyGhiKwhM2Day[idx], 0.1)
  );
  const t2m = monthKeys.map((k, idx) =>
    cleanVal(params.T2M[k], fallback.monthlyTempC[idx], -60)
  );
  const tMaxVals = monthKeys.map((k, idx) =>
    cleanVal(params.T2M_MAX?.[k], t2m[idx] + 6, -50)
  );
  const tMinVals = monthKeys.map((k, idx) =>
    cleanVal(params.T2M_MIN?.[k], t2m[idx] - 6, -70)
  );

  return {
    monthlyGhiKwhM2Day: ghi.map((v) => Number(Math.max(0.5, v).toFixed(2))),
    monthlyTempC: t2m.map((v) => Number(v.toFixed(1))),
    maxTempC: Number(Math.max(...tMaxVals).toFixed(1)),
    minTempC: Number(Math.min(...tMinVals).toFixed(1)),
    avgTempC: Number((t2m.reduce((a, b) => a + b, 0) / 12).toFixed(1)),
    source: 'nasa-power',
    lastFetchedAt: new Date().toISOString(),
  };
}

/**
 * Estimate monthly Plane-of-Array (POA) irradiation using isotropic sky transposition
 * (Erbs diffuse fraction + Liu-Jordan tilt factor) for a fixed-tilt array.
 */
function transposeGhiToPoa(
  ghiKwhM2Day: number,
  latDeg: number,
  doy: number,
  tiltDeg: number,
  azimuthDeg: number,
  albedo: number
): number {
  if (tiltDeg <= 0.5) return ghiKwhM2Day;

  const latRad = latDeg * DEG_TO_RAD;
  const tiltRad = tiltDeg * DEG_TO_RAD;
  const decl = 23.45 * Math.sin((360 / 365) * (doy - 81) * DEG_TO_RAD) * DEG_TO_RAD;

  // Extraterrestrial daily irradiation
  const dr = 1 + 0.033 * Math.cos(((2 * Math.PI) / 365) * doy);
  const cosWs = Math.max(-0.99, Math.min(0.99, -Math.tan(latRad) * Math.tan(decl)));
  const ws = Math.acos(cosWs);
  const raKwh =
    (((24 * 60) / Math.PI) *
      0.082 *
      dr *
      (ws * Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.sin(ws))) /
    3.6;

  // Clearness index Kt & simplified Erbs diffuse fraction Kd
  const kt = Math.max(0.15, Math.min(0.82, ghiKwhM2Day / Math.max(0.5, raKwh)));
  const kd =
    kt <= 0.22
      ? 1 - 0.09 * kt
      : kt <= 0.8
        ? 0.9511 - 0.1604 * kt + 4.388 * kt ** 2 - 16.638 * kt ** 3 + 12.336 * kt ** 4
        : 0.165;
  const dhi = ghiKwhM2Day * Math.max(0.1, Math.min(0.95, kd));
  const bhi = Math.max(0, ghiKwhM2Day - dhi);

  // Ideal equator-facing azimuth (180° in NH, 0° in SH)
  const idealAzimuth = latDeg >= 0 ? 180 : 0;
  let azDiff = Math.abs(azimuthDeg - idealAzimuth);
  if (azDiff > 180) azDiff = 360 - azDiff;
  const azFactor = Math.cos(azDiff * DEG_TO_RAD);

  // Geometric beam tilt ratio Rb (equator-facing approximation adjusted for azimuth)
  const effLat = latDeg >= 0 ? latDeg - tiltDeg * Math.max(0, azFactor) : latDeg + tiltDeg * Math.max(0, azFactor);
  const effLatRad = effLat * DEG_TO_RAD;
  const cosWsT = Math.max(-0.99, Math.min(0.99, -Math.tan(effLatRad) * Math.tan(decl)));
  const wsT = Math.min(ws, Math.acos(cosWsT));

  const num =
    wsT * Math.sin(effLatRad) * Math.sin(decl) +
    Math.cos(effLatRad) * Math.cos(decl) * Math.sin(wsT);
  const den = Math.max(
    0.05,
    ws * Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.sin(ws)
  );
  let rb = Math.max(0.4, Math.min(2.4, num / den));
  // Blend Rb toward 1 when azimuth deviates strongly away from equator
  rb = 1 + (rb - 1) * Math.max(0.25, azFactor);

  // Isotropic sky diffuse + ground reflected
  const poaBeam = bhi * rb;
  const poaDiffuse = dhi * ((1 + Math.cos(tiltRad)) / 2);
  const poaGround = ghiKwhM2Day * albedo * ((1 - Math.cos(tiltRad)) / 2);

  return Math.max(0.2, poaBeam + poaDiffuse + poaGround);
}

/** Run full monthly & annual solar PV energy production simulation. */
export function runSolarSimulation(params: {
  dcCapacityKw: number;
  lat: number;
  tiltDeg: number;
  azimuthDeg: number;
  climate: SiteClimateConfig;
  losses: LossFactors;
  panel: SolarPanelSpec;
  inverterEfficiencyPct: number;
  tariffPkrPerKwh: number;
  dcAcRatio?: number;
}): SimulationResult {
  const {
    dcCapacityKw,
    lat,
    tiltDeg,
    azimuthDeg,
    climate,
    losses,
    panel,
    inverterEfficiencyPct,
    tariffPkrPerKwh,
    dcAcRatio = 1.2,
  } = params;

  // Non-thermal loss multiplier
  const nonThermalFactor =
    (1 - losses.shadingPct / 100) *
    (1 - losses.soilingPct / 100) *
    (1 - losses.lidPct / 100) *
    (1 - losses.mismatchPct / 100) *
    (1 - losses.dcWiringPct / 100) *
    (1 - losses.acWiringPct / 100) *
    (1 - losses.availabilityPct / 100);

  // Clipping loss estimate if DC/AC > 1.25
  const clippingLossPct =
    dcAcRatio > 1.25 ? Math.min(12, Math.pow(dcAcRatio - 1.25, 1.35) * 9.5) : 0;
  const invFactor = (inverterEfficiencyPct / 100) * (1 - clippingLossPct / 100);

  const monthly: MonthlySimulationPoint[] = [];
  let totalAnnualEnergyKwh = 0;
  let totalPoaYearly = 0;
  let weightedThermalLoss = 0;

  for (let m = 0; m < 12; m++) {
    const ghi = climate.monthlyGhiKwhM2Day[m] ?? 4.5;
    const temp = climate.monthlyTempC[m] ?? 22;
    const days = DAYS_IN_MONTH[m];
    const poa = transposeGhiToPoa(
      ghi,
      lat,
      MID_DAY_OF_YEAR[m],
      tiltDeg,
      azimuthDeg,
      losses.albedo
    );

    // NOCT cell temperature at representative peak sun irradiance (~800 W/m²)
    const effIrr = Math.min(950, Math.max(400, (poa / 6) * 800));
    const cellTempC = temp + ((panel.noctC - 20) / 800) * effIrr;
    const thermalDelta = (cellTempC - 25) * (panel.tempCoeffPmaxPct / 100);
    const thermalLossPct = Math.max(-4, Math.min(20, -thermalDelta * 100));
    const thermalFactor = 1 - thermalLossPct / 100;

    const poaMonth = poa * days;
    const specificYield = poaMonth * nonThermalFactor * thermalFactor * invFactor;
    const energyKwh = specificYield * dcCapacityKw;

    totalPoaYearly += poaMonth;
    totalAnnualEnergyKwh += energyKwh;
    weightedThermalLoss += thermalLossPct * poaMonth;

    monthly.push({
      month: MONTHS[m],
      ghiKwhM2Day: Number(ghi.toFixed(2)),
      poaKwhM2Day: Number(poa.toFixed(2)),
      tempC: Number(temp.toFixed(1)),
      cellTempC: Number(cellTempC.toFixed(1)),
      thermalLossPct: Number(thermalLossPct.toFixed(1)),
      energyKwh: Math.round(energyKwh),
      specificYield: Number(specificYield.toFixed(1)),
    });
  }

  const avgThermalLossPct = totalPoaYearly > 0 ? weightedThermalLoss / totalPoaYearly : 6;
  const specificYieldKwhKwp = dcCapacityKw > 0 ? totalAnnualEnergyKwh / dcCapacityKw : 0;
  const performanceRatioPct =
    totalPoaYearly > 0 ? (specificYieldKwhKwp / totalPoaYearly) * 100 : 0;
  const totalSystemLossPct = Math.max(0, 100 - performanceRatioPct);

  // EPA/IEA global average grid emissions factor (~0.41 kg CO2/kWh)
  const co2OffsetTonsPerYear = (totalAnnualEnergyKwh * 0.41) / 1000;
  const estimatedAnnualSavingsPkr = totalAnnualEnergyKwh * Math.max(0, tariffPkrPerKwh);

  const dataSourceLabel =
    climate.source === 'nasa-power'
      ? 'NASA POWER Satellite Climatology (Estimated)'
      : climate.source === 'manual'
        ? 'Manual Site Resource Input (Estimated)'
        : 'Latitude Clear-Sky Model (Offline Estimate)';

  const lossBreakdown = [
    {label: 'Temperature', pct: Number(avgThermalLossPct.toFixed(1))},
    {label: 'Soiling', pct: losses.soilingPct},
    {label: 'Shading', pct: losses.shadingPct},
    {label: 'Mismatch & LID', pct: Number((losses.mismatchPct + losses.lidPct).toFixed(1))},
    {label: 'DC & AC Wiring', pct: Number((losses.dcWiringPct + losses.acWiringPct).toFixed(1))},
    {label: 'Inverter', pct: Number((100 - inverterEfficiencyPct).toFixed(1))},
    ...(clippingLossPct > 0.1
      ? [{label: 'Clipping', pct: Number(clippingLossPct.toFixed(1))}]
      : []),
    {label: 'Availability', pct: losses.availabilityPct},
  ];

  return {
    monthly,
    annualEnergyKwh: Math.round(totalAnnualEnergyKwh),
    specificYieldKwhKwp: Number(specificYieldKwhKwp.toFixed(0)),
    performanceRatioPct: Number(performanceRatioPct.toFixed(1)),
    avgThermalLossPct: Number(avgThermalLossPct.toFixed(1)),
    totalSystemLossPct: Number(totalSystemLossPct.toFixed(1)),
    co2OffsetTonsPerYear: Number(co2OffsetTonsPerYear.toFixed(1)),
    estimatedAnnualSavingsPkr: Math.round(estimatedAnnualSavingsPkr),
    dataSourceLabel,
    isMeasured: false,
    lossBreakdown,
  };
}
