import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Customer,
  EquipmentLibrary,
  SimulationResult,
  SolarProject,
} from '../types/solar';
import {SystemElectricalSummary} from './electricalCalc';
import {
  captureSatelliteRoofImage,
  MapCaptureOptions,
} from './satelliteCapture';
import {
  CURRENCY_CODE,
  formatPkr,
  formatPkrUnit,
} from './currency';
import {
  calculatePolygonAreaM2,
  getPanelCornersLocal,
  latLngToLocal,
} from './solarGeo';

export const COMPANY_NAME = 'Shahid Electrical Solar Energy';

export interface PdfExportResult {
  ok: boolean;
  satelliteIncluded: boolean;
  satellitePartial: boolean;
  satelliteWarning?: string;
  basemap: 'satellite' | 'hybrid' | 'street';
  zoomUsed: number;
  loadedTiles: number;
  totalTiles: number;
}

/** Render a crisp CAD roof & solar panel layout graphic to a data URL for embedding in the PDF. */
export function renderRoofSchematicDataUrl(project: SolarProject): string {
  const width = 1200;
  const height = 640;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean drafting grid background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Gather all geometry bounds in local meters
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const r of project.roofs) {
    for (const p of r.points) {
      const lp = latLngToLocal(p, project.center);
      include(lp.x, lp.y);
    }
  }
  for (const pn of project.panels) {
    const lp = latLngToLocal(pn.center, project.center);
    include(lp.x - pn.widthM, lp.y - pn.heightM);
    include(lp.x + pn.widthM, lp.y + pn.heightM);
  }

  if (!isFinite(minX)) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No roof geometry defined yet', width / 2, height / 2);
    return canvas.toDataURL('image/png');
  }

  const pad = 70;
  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const toCanvas = (x: number, y: number) => ({
    x: width / 2 + (x - cx) * scale,
    y: height / 2 - (y - cy) * scale,
  });

  // Draw roof polygons
  for (const r of project.roofs) {
    if (r.points.length < 3) continue;
    ctx.beginPath();
    r.points.forEach((p, idx) => {
      const lp = latLngToLocal(p, project.center);
      const cp = toCanvas(lp.x, lp.y);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Edge dimension labels
    ctx.font = '600 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < r.points.length; i++) {
      const a = latLngToLocal(r.points[i], project.center);
      const b = latLngToLocal(r.points[(i + 1) % r.points.length], project.center);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 3) continue;
      const mid = toCanvas((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(mid.x - 28, mid.y - 10, 56, 20);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(`${len.toFixed(1)}m`, mid.x, mid.y);
    }
  }

  // Draw keepout zones
  for (const k of project.keepouts) {
    if (k.points.length < 3) continue;
    ctx.beginPath();
    k.points.forEach((p, idx) => {
      const lp = latLngToLocal(p, project.center);
      const cp = toCanvas(lp.x, lp.y);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(234, 88, 12, 0.55)';
    ctx.fill();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Draw solar panels
  for (const pn of project.panels) {
    const centerLocal = latLngToLocal(pn.center, project.center);
    const corners = getPanelCornersLocal(centerLocal, pn.widthM, pn.heightM, pn.rotationDeg);
    ctx.beginPath();
    corners.forEach((c, idx) => {
      const cp = toCanvas(c.x, c.y);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#2563eb';
    ctx.fill();
    ctx.strokeStyle = '#bfdbfe';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // North arrow
  const nx = width - 64;
  const ny = 64;
  ctx.beginPath();
  ctx.arc(nx, ny, 28, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(nx, ny - 18);
  ctx.lineTo(nx + 7, ny + 8);
  ctx.lineTo(nx, ny + 2);
  ctx.lineTo(nx - 7, ny + 8);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny + 21);

  // Scale bar (5m, 10m, or 20m)
  const barMeters = spanX > 70 ? 20 : spanX > 35 ? 10 : 5;
  const barPx = barMeters * scale;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(24, height - 56, barPx + 24, 34);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(36, height - 34);
  ctx.lineTo(36 + barPx, height - 34);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Scale: ${barMeters} m`, 36, height - 45);

  // Footer caption
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 12px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${project.panels.length} modules  |  ${project.center.lat.toFixed(5)}°, ${project.center.lng.toFixed(5)}°`,
    width - 24,
    height - 32
  );

  return canvas.toDataURL('image/png');
}

/** Render monthly energy production bar chart to canvas for PDF embedding. */
function renderProductionChartDataUrl(sim: SimulationResult): string {
  const width = 1000;
  const height = 340;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const padL = 70;
  const padR = 30;
  const padT = 36;
  const padB = 46;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const maxVal = Math.max(100, ...sim.monthly.map((m) => m.energyKwh)) * 1.15;

  // Grid lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.font = '500 12px monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const val = (maxVal / 4) * i;
    const y = padT + chartH - (val / maxVal) * chartH;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(val).toLocaleString()}`, padL - 10, y);
  }

  // Bars
  const slotW = chartW / 12;
  const barW = slotW * 0.62;
  sim.monthly.forEach((m, i) => {
    const barH = (m.energyKwh / maxVal) * chartH;
    const x = padL + i * slotW + (slotW - barW) / 2;
    const y = padT + chartH - barH;
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(x, y, barW, barH);
    ctx.fillStyle = '#334155';
    ctx.font = '600 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(m.month, x + barW / 2, height - 20);
  });

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Estimated Monthly AC Energy Production (kWh)', padL, 18);

  return canvas.toDataURL('image/png');
}

export async function generateProjectPdfReport(params: {
  project: SolarProject;
  customer?: Customer;
  equipment: EquipmentLibrary;
  electrical: SystemElectricalSummary;
  simulation: SimulationResult;
  mapOptions?: MapCaptureOptions;
}): Promise<PdfExportResult> {
  const {project, customer, equipment, electrical, simulation, mapOptions} = params;

  // Capture real CORS-safe aerial satellite map tiles with overlaid roof/panels
  const satellite = await captureSatelliteRoofImage(project, mapOptions);

  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const pageW = doc.internal.pageSize.getWidth();

  // ================= PAGE 1: Header, KPIs, Info & Satellite Roof View =================
  doc.setFillColor(28, 33, 39);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 29, pageW, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text(COMPANY_NAME, 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Commercial & Industrial Solar PV Engineering Proposal', 14, 20);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(project.name, pageW - 14, 13, {align: 'right'});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${new Date().toLocaleDateString()}`, pageW - 14, 20, {align: 'right'});

  // KPI summary row
  const kpiY = 36;
  const kpis = [
    {label: 'Installed DC Capacity', val: `${electrical.totalDcKw.toFixed(2)} kWp`},
    {label: 'Total Solar Modules', val: `${electrical.totalPanels.toLocaleString()} pcs`},
    {label: 'Inverter AC Capacity', val: `${electrical.totalAcKw.toFixed(1)} kW`},
    {label: 'Est. Annual Yield', val: `${Math.round(simulation.annualEnergyKwh).toLocaleString()} kWh`},
  ];
  const cardW = (pageW - 28 - 9) / 4;
  kpis.forEach((k, i) => {
    const x = 14 + i * (cardW + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, kpiY, cardW, 18, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + 3, kpiY + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, x + 3, kpiY + 13.5);
  });

  // Customer & Project Details
  const totalRoofArea = project.roofs.reduce(
    (sum, r) => sum + calculatePolygonAreaM2(r.points, project.center),
    0
  );
  autoTable(doc, {
    startY: 59,
    theme: 'grid',
    headStyles: {fillColor: [37, 44, 53], fontSize: 8.5},
    bodyStyles: {fontSize: 8.2, cellPadding: 2.2},
    head: [['Customer & Site Information', 'Details', 'Design Summary', 'Value']],
    body: [
      ['Company', customer?.companyName ?? 'Not assigned', 'Building Type', project.buildingType],
      ['Contact', customer?.contactName ?? '—', 'Total Roof Area', `${totalRoofArea.toFixed(1)} m²`],
      ['Email / Phone', `${customer?.email ?? '—'}  ${customer?.phone ?? ''}`.trim(), 'DC / AC Ratio', electrical.overallDcAcRatio.toFixed(2)],
      ['Location', project.locationName, 'Performance Ratio', `${simulation.performanceRatioPct.toFixed(1)}%`],
      ['Coordinates', `${project.center.lat.toFixed(5)}°, ${project.center.lng.toFixed(5)}°`, 'Specific Yield', `${simulation.specificYieldKwhKwp} kWh/kWp/yr`],
      ['Currency', `${CURRENCY_CODE} (Pakistani Rupees)`, 'Est. Annual Value', `${formatPkr(simulation.estimatedAnnualSavingsPkr)} (${formatPkrUnit(project.tariffPkrPerKwh)}/kWh)`],
    ],
  });

  // Section 1: SATELLITE ROOF VIEW (Real Aerial Imagery + Overlays)
  const afterInfoY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? 100;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Satellite Roof View', 14, afterInfoY + 9);

  const imgW = pageW - 28;
  const imgH = 100;
  if (satellite.ok && satellite.dataUrl) {
    doc.addImage(satellite.dataUrl, 'JPEG', 14, afterInfoY + 12, imgW, imgH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const caption = satellite.partial
      ? `${satellite.attribution} · Partial capture (${satellite.loadedTiles}/${satellite.totalTiles} tiles loaded). Basemap: ${satellite.basemap}, Zoom ${satellite.zoomUsed}.`
      : `${satellite.attribution} · Basemap: ${satellite.basemap}, Zoom ${satellite.zoomUsed}. Roof boundary (amber), setback (dashed), keepouts (orange), and solar modules (blue).`;
    doc.text(doc.splitTextToSize(caption, imgW), 14, afterInfoY + 116);
  } else {
    // Explicit warning box — never silently blank!
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(14, afterInfoY + 12, imgW, 38, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(146, 64, 14);
    doc.text('Satellite Imagery Unavailable', 20, afterInfoY + 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 53, 15);
    const warnMsg =
      satellite.warning ??
      'Aerial satellite imagery could not be captured. See Section 2 on the next page for the scaled Technical Roof Layout schematic.';
    doc.text(doc.splitTextToSize(warnMsg, imgW - 12), 20, afterInfoY + 32);
  }

  // ================= PAGE 2: Technical Roof Layout & Electrical Verification =================
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Technical Roof Layout (CAD Schematic)', 14, 18);

  const schematic = renderRoofSchematicDataUrl(project);
  if (schematic) {
    doc.addImage(schematic, 'PNG', 14, 22, imgW, 97);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'True metric scale schematic showing roof edge dimensions (m), obstruction keepouts, panel positions, north arrow, and scale bar.',
    14,
    123
  );

  // Section 3: Inverter & String Configuration Verification
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Inverter & String Configuration Verification', 14, 134);

  autoTable(doc, {
    startY: 138,
    theme: 'striped',
    headStyles: {fillColor: [37, 44, 53], fontSize: 8},
    bodyStyles: {fontSize: 7.8, cellPadding: 2.2},
    head: [['Inv.', 'Model', 'DC kWp', 'DC/AC', 'Strings', 'Voc Cold', 'Vmp Hot', 'DC Drop', 'AC Drop', 'Status']],
    body:
      electrical.analyses.length > 0
        ? electrical.analyses.map((a) => [
            a.label,
            `${a.inverter.brand} ${a.inverter.ratedAcPowerKw}kW`,
            a.assignedDcKw.toFixed(1),
            a.dcAcRatio.toFixed(2),
            `${a.mpptAllocations.reduce((sum, m) => sum + m.strings, 0)}`,
            `${a.vocStringMaxV.toFixed(0)} V`,
            `${a.vmpStringMinV.toFixed(0)} V`,
            `${a.dcVoltageDropPct.toFixed(2)}%`,
            `${a.acVoltageDropPct.toFixed(2)}%`,
            a.status.toUpperCase(),
          ])
        : [['—', 'No inverters assigned', '—', '—', '0', '—', '—', '—', '—', 'INFO']],
  });

  // Bill of Materials (stays on Page 2 if space allows, otherwise flows cleanly)
  const primaryPanel =
    equipment.panels.find((p) => p.id === project.roofs[0]?.rules.panelId) ?? equipment.panels[0];
  const mounting = equipment.accessories.find((a) => a.id === project.mountingId);
  const invGroups = new Map<string, {name: string; qty: number; unitPrice: number}>();
  for (const a of project.electrical.assignments) {
    const inv = equipment.inverters.find((i) => i.id === a.inverterId);
    if (!inv) continue;
    const prev = invGroups.get(inv.id) ?? {
      name: `${inv.brand} ${inv.model}`,
      qty: 0,
      unitPrice: inv.pricePkr,
    };
    prev.qty += 1;
    invGroups.set(inv.id, prev);
  }

  const afterStrY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? 185;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Major Equipment Bill of Materials (PKR)', 14, afterStrY + 11);

  let bomSubtotalPkr = 0;
  const bomBody: (string | number)[][] = [];
  if (primaryPanel) {
    const panelTotal = electrical.totalPanels * primaryPanel.pricePkr;
    bomSubtotalPkr += panelTotal;
    bomBody.push([
      'Solar Module',
      `${primaryPanel.brand} ${primaryPanel.model}`,
      `${electrical.totalPanels} pcs`,
      formatPkrUnit(primaryPanel.pricePkr),
      formatPkr(panelTotal),
    ]);
  }
  for (const g of Array.from(invGroups.values())) {
    const invTotal = g.qty * g.unitPrice;
    bomSubtotalPkr += invTotal;
    bomBody.push([
      'Inverter',
      g.name,
      `${g.qty} units`,
      formatPkrUnit(g.unitPrice),
      formatPkr(invTotal),
    ]);
  }
  if (mounting) {
    const totalWp = electrical.totalDcKw * 1000;
    const cost = mounting.unit === 'per Wp' ? totalWp * mounting.pricePkr : mounting.pricePkr;
    bomSubtotalPkr += cost;
    bomBody.push([
      'Mounting',
      `${mounting.brand} ${mounting.model}`,
      mounting.unit === 'per Wp' ? `${electrical.totalDcKw.toFixed(1)} kWp` : '1 lot',
      `${formatPkrUnit(mounting.pricePkr)}${mounting.unit === 'per Wp' ? '/Wp' : ''}`,
      formatPkr(cost),
    ]);
  }
  if (bomBody.length > 0) {
    bomBody.push([
      'Subtotal',
      'Estimated Major Equipment Total (excl. cables, installation & taxes)',
      '—',
      '—',
      formatPkr(bomSubtotalPkr),
    ]);
  }

  autoTable(doc, {
    startY: afterStrY + 15,
    theme: 'grid',
    headStyles: {fillColor: [37, 44, 53], fontSize: 8},
    bodyStyles: {fontSize: 8, cellPadding: 2.3},
    head: [['Category', 'Product Specification', 'Quantity', `Unit Cost (${CURRENCY_CODE})`, `Est. Total (${CURRENCY_CODE})`]],
    body: bomBody,
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.row.index === bomBody.length - 1 && bomBody.length > 0) {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fillColor = [248, 250, 252];
      }
    },
  });

  // ================= PAGE 3: Energy Simulation Chart, Table & Notes =================
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('5. Estimated Solar Energy Production', 14, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Source: ${simulation.dataSourceLabel}. Values are engineering estimates, not measured production.`,
    14,
    23
  );

  const chartUrl = renderProductionChartDataUrl(simulation);
  if (chartUrl) {
    doc.addImage(chartUrl, 'PNG', 14, 27, imgW, 62);
  }

  autoTable(doc, {
    startY: 93,
    theme: 'striped',
    headStyles: {fillColor: [37, 44, 53], fontSize: 8},
    bodyStyles: {fontSize: 8, cellPadding: 2.2},
    head: [['Month', 'GHI (kWh/m²/d)', 'POA (kWh/m²/d)', 'Ambient °C', 'Thermal Loss', 'Est. Energy (kWh)']],
    body: [
      ...simulation.monthly.map((m) => [
        m.month,
        m.ghiKwhM2Day.toFixed(2),
        m.poaKwhM2Day.toFixed(2),
        `${m.tempC.toFixed(1)}°`,
        `${m.thermalLossPct.toFixed(1)}%`,
        m.energyKwh.toLocaleString(),
      ]),
      [
        'Annual Total',
        '—',
        '—',
        `${project.climate.avgTempC.toFixed(1)}° avg`,
        `${simulation.avgThermalLossPct.toFixed(1)}% avg`,
        `${simulation.annualEnergyKwh.toLocaleString()} kWh`,
      ],
    ],
  });

  // Section 6: Engineering Notes & Disclaimers
  const finalY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? 210;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('6. Engineering Notes & Disclaimers', 14, finalY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const notesText =
    `${project.notes ? `${project.notes}\n\n` : ''}All monetary figures are stated in Pakistani Rupees (PKR / Rs.). Estimated annual bill savings of ${formatPkr(simulation.estimatedAnnualSavingsPkr)} assume a tariff of ${formatPkrUnit(project.tariffPkrPerKwh)}/kWh. Verify roof structural loading capacity, local electrical code compliance, and shading conditions on site prior to procurement and installation. String sizing assumes T_cell = T_max + 25°C, conductor resistivity at 70°C, PF 0.99, and DC cable ampacity ≥ 1.25 × Isc.`;
  doc.text(doc.splitTextToSize(notesText, imgW), 14, finalY + 18);

  // Branded page footer numbers
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${COMPANY_NAME}  ·  ${project.name}  ·  Page ${p} of ${pages}`,
      pageW / 2,
      290,
      {align: 'center'}
    );
  }

  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${safeName}-solar-proposal.pdf`);

  return {
    ok: true,
    satelliteIncluded: satellite.ok,
    satellitePartial: satellite.partial,
    satelliteWarning: satellite.warning,
    basemap: satellite.basemap,
    zoomUsed: satellite.zoomUsed,
    loadedTiles: satellite.loadedTiles,
    totalTiles: satellite.totalTiles,
  };
}
