import React, {useState} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {CloudDownload, FileDown, Info} from 'lucide-react';
import {
  Customer,
  EquipmentLibrary,
  LossFactors,
  SimulationResult,
  SiteClimateConfig,
  SolarProject,
} from '../types/solar';
import {SystemElectricalSummary} from '../utils/electricalCalc';
import {fetchNasaPowerClimate} from '../utils/solarSim';
import {generateProjectPdfReport} from '../utils/pdfReport';
import {MapCaptureOptions} from '../utils/satelliteCapture';
import {formatPkr} from '../utils/currency';

interface SimulationViewProps {
  project: SolarProject;
  customer?: Customer;
  equipment: EquipmentLibrary;
  electrical: SystemElectricalSummary;
  simulation: SimulationResult;
  onUpdateLosses: (losses: LossFactors) => void;
  onUpdateClimate: (climate: SiteClimateConfig) => void;
  onUpdateTariff: (tariff: number) => void;
  onUpdateNotes: (notes: string) => void;
  onBackToMap: () => void;
  mapOptions?: MapCaptureOptions;
}

export const SimulationView: React.FC<SimulationViewProps> = ({
  project,
  customer,
  equipment,
  electrical,
  simulation,
  onUpdateLosses,
  onUpdateClimate,
  onUpdateTariff,
  onUpdateNotes,
  onBackToMap,
  mapOptions,
}) => {
  const [fetching, setFetching] = useState(false);
  const [fetchNote, setFetchNote] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<{kind: 'ok' | 'warn'; text: string} | null>(null);

  const handleFetchClimate = async () => {
    setFetching(true);
    setFetchNote('');
    try {
      const next = await fetchNasaPowerClimate(project.center.lat, project.center.lng);
      onUpdateClimate(next);
      setFetchNote('Updated with live NASA POWER satellite solar climatology.');
    } catch {
      setFetchNote('Unable to reach NASA POWER right now (offline or blocked). Current model retained.');
    } finally {
      setFetching(false);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setPdfNotice(null);
    try {
      const result = await generateProjectPdfReport({
        project,
        customer,
        equipment,
        electrical,
        simulation,
        mapOptions,
      });
      if (!result.satelliteIncluded) {
        setPdfNotice({
          kind: 'warn',
          text:
            result.satelliteWarning ||
            'Satellite imagery could not be captured. The PDF includes a warning notice and the full Technical Roof Layout schematic.',
        });
      } else if (result.satellitePartial) {
        setPdfNotice({
          kind: 'warn',
          text:
            result.satelliteWarning ||
            'Some satellite map tiles failed to load. The PDF includes partial imagery plus the full Technical Roof Layout schematic.',
        });
      } else {
        setPdfNotice({
          kind: 'ok',
          text: `PDF exported with both Satellite Roof View (${result.basemap}, zoom ${result.zoomUsed}) and Technical Roof Layout schematic.`,
        });
      }
    } catch {
      setPdfNotice({
        kind: 'warn',
        text: 'Failed to generate PDF report. Please check browser console or retry.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto eng-scroll bg-[#f4f6f8] p-6">
      <div className="max-w-[1160px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Solar Energy Production Simulation & Proposal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {simulation.dataSourceLabel} · All outputs are engineering estimates, not measured generation.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleFetchClimate}
              disabled={fetching}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              {fetching ? 'Fetching NASA POWER...' : 'Refresh Solar Resource'}
            </button>
            <button
              onClick={onBackToMap}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Back to Map
            </button>
            <button
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-md shadow-xs"
            >
              <FileDown className="w-4 h-4" />
              {exportingPdf ? 'Capturing Map & PDF...' : 'Download PDF Report'}
            </button>
          </div>
        </div>

        {fetchNote && (
          <div className="text-xs text-slate-700 bg-blue-50 border border-blue-200 rounded-md px-3.5 py-2">
            {fetchNote}
          </div>
        )}

        {pdfNotice && (
          <div
            className={`text-xs rounded-md px-3.5 py-2.5 border flex items-center justify-between gap-3 ${
              pdfNotice.kind === 'warn'
                ? 'text-amber-950 bg-amber-50 border-amber-300'
                : 'text-emerald-900 bg-emerald-50 border-emerald-200'
            }`}
          >
            <span>{pdfNotice.text}</span>
            <button
              onClick={() => setPdfNotice(null)}
              className="text-[11px] font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Simulation KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Est. Annual Energy</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {simulation.annualEnergyKwh.toLocaleString()} kWh
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {simulation.co2OffsetTonsPerYear} t CO₂ offset/yr
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Specific Yield</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {simulation.specificYieldKwhKwp} <span className="text-xs font-sans font-normal text-slate-500">kWh/kWp</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              DC {electrical.totalDcKw.toFixed(1)} kWp
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Performance Ratio (PR)</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {simulation.performanceRatioPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              Avg thermal loss {simulation.avgThermalLossPct.toFixed(1)}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Est. Annual Value (PKR)</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {formatPkr(simulation.estimatedAnnualSavingsPkr)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
              Tariff Rs.
              <input
                type="number"
                step="0.01"
                min="0"
                value={project.tariffPkrPerKwh}
                onChange={(e) => onUpdateTariff(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-16 px-1 py-0 border border-slate-200 rounded font-mono text-[11px] tabular-nums"
              />
              /kWh
            </div>
          </div>
        </div>

        {/* Chart + Loss Factor Editor */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Monthly Estimated AC Production (kWh)
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                {project.center.lat.toFixed(3)}°, {project.center.lng.toFixed(3)}°
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={simulation.monthly} margin={{top: 8, right: 12, left: 0, bottom: 0}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{fontSize: 11, fill: '#475569'}} axisLine={false} tickLine={false} />
                  <YAxis tick={{fontSize: 11, fill: '#475569'}} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value: unknown) => [`${Number(value).toLocaleString()} kWh`, 'Est. Production']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                    }}
                  />
                  <Bar dataKey="energyKwh" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">System Loss Parameters</h3>
            <div className="space-y-2 text-xs">
              {(
                [
                  ['shadingPct', 'Shading Loss (%)'],
                  ['soilingPct', 'Soiling / Dust (%)'],
                  ['lidPct', 'Light-Induced Degrad. (%)'],
                  ['mismatchPct', 'Module Mismatch (%)'],
                  ['dcWiringPct', 'DC Ohmic Loss (%)'],
                  ['acWiringPct', 'AC Ohmic Loss (%)'],
                  ['availabilityPct', 'Grid / Downtime (%)'],
                  ['albedo', 'Ground Albedo (0–0.8)'],
                ] as [keyof LossFactors, string][]
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <label className="text-slate-600">{label}</label>
                  <input
                    type="number"
                    step={key === 'albedo' ? '0.05' : '0.1'}
                    min="0"
                    max={key === 'albedo' ? '0.8' : '30'}
                    value={project.losses[key]}
                    onChange={(e) =>
                      onUpdateLosses({
                        ...project.losses,
                        [key]: Math.max(0, parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-20 px-2 py-1 border border-slate-200 rounded font-mono tabular-nums text-right"
                  />
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">Estimated Loss Breakdown</div>
              {simulation.lossBreakdown.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-[11px]">
                  <span className="w-24 text-slate-600 truncate">{item.label}</span>
                  <div className="flex-1 h-2 bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-amber-500"
                      style={{width: `${Math.min(100, item.pct * 8)}%`}}
                    />
                  </div>
                  <span className="w-10 text-right font-mono tabular-nums text-slate-800">
                    {item.pct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Monthly Irradiance & Energy Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70">
            <h3 className="text-sm font-semibold text-slate-900">
              Monthly Solar Resource & Yield Breakdown
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-3 py-2.5 text-right">GHI (kWh/m²/d)</th>
                  <th className="px-3 py-2.5 text-right">POA (kWh/m²/d)</th>
                  <th className="px-3 py-2.5 text-right">Ambient °C</th>
                  <th className="px-3 py-2.5 text-right">Est. Cell °C</th>
                  <th className="px-3 py-2.5 text-right">Thermal Loss</th>
                  <th className="px-3 py-2.5 text-right">Yield (kWh/kWp)</th>
                  <th className="px-4 py-2.5 text-right">Est. Energy (kWh)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {simulation.monthly.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-sans font-semibold text-slate-800">{m.month}</td>
                    <td className="px-3 py-2 text-right">{m.ghiKwhM2Day.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{m.poaKwhM2Day.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{m.tempC.toFixed(1)}°</td>
                    <td className="px-3 py-2 text-right">{m.cellTempC.toFixed(1)}°</td>
                    <td className="px-3 py-2 text-right">{m.thermalLossPct.toFixed(1)}%</td>
                    <td className="px-3 py-2 text-right">{m.specificYield.toFixed(1)}</td>
                    <td className="px-4 py-2 text-right font-semibold text-slate-900">
                      {m.energyKwh.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Engineering Notes for PDF */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <label className="block text-sm font-semibold text-slate-900 mb-2">
            Engineering Notes (Included in PDF Report)
          </label>
          <textarea
            rows={3}
            value={project.notes}
            onChange={(e) => onUpdateNotes(e.target.value)}
            placeholder="Record structural roof notes, shading observations, grid tie-in details, or client assumptions..."
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          />
        </div>
      </div>
    </div>
  );
};
