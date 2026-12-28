import React, {useState} from 'react';
import {AlertTriangle, CheckCircle2, CloudDownload, Plus, Trash2, XCircle, Zap} from 'lucide-react';
import {
  EquipmentLibrary,
  InverterAssignment,
  SiteClimateConfig,
  SolarPanelSpec,
  SolarProject,
} from '../types/solar';
import {
  autoConfigureQuickString,
  SystemElectricalSummary,
} from '../utils/electricalCalc';
import {fetchNasaPowerClimate} from '../utils/solarSim';

interface ElectricalPanelProps {
  project: SolarProject;
  equipment: EquipmentLibrary;
  activePanel: SolarPanelSpec;
  summary: SystemElectricalSummary;
  selectedQuickInvId?: string;
  onSelectQuickInvId?: (inverterId: string) => void;
  onUpdateAssignments: (assignments: InverterAssignment[], note?: string) => void;
  onUpdateClimate: (climate: SiteClimateConfig) => void;
}

export const ElectricalPanel: React.FC<ElectricalPanelProps> = ({
  project,
  equipment,
  activePanel,
  summary,
  selectedQuickInvId,
  onSelectQuickInvId,
  onUpdateAssignments,
  onUpdateClimate,
}) => {
  const resolveDefaultInverterId = () => {
    const assignedId = project.electrical.assignments[0]?.inverterId;
    if (assignedId && equipment.inverters.some((i) => i.id === assignedId)) {
      return assignedId;
    }
    return equipment.inverters[0]?.id ?? '';
  };

  const [localQuickInvId, setLocalQuickInvId] = useState<string>(resolveDefaultInverterId);
  const quickInvId =
    selectedQuickInvId && equipment.inverters.some((i) => i.id === selectedQuickInvId)
      ? selectedQuickInvId
      : equipment.inverters.some((i) => i.id === localQuickInvId)
        ? localQuickInvId
        : resolveDefaultInverterId();

  const handleQuickInvChange = (inverterId: string) => {
    setLocalQuickInvId(inverterId);
    onSelectQuickInvId?.(inverterId);
  };

  const [targetRatio, setTargetRatio] = useState(1.2);
  const [fetchingClimate, setFetchingClimate] = useState(false);
  const [climateMsg, setClimateMsg] = useState('');

  const handleQuickString = () => {
    const inv = equipment.inverters.find((i) => i.id === quickInvId) ?? equipment.inverters[0];
    if (!inv || summary.totalPanels === 0) return;
    handleQuickInvChange(inv.id);
    const generated = autoConfigureQuickString(
      summary.totalPanels,
      inv,
      activePanel,
      project.climate,
      equipment.cables,
      targetRatio
    );
    onUpdateAssignments(
      generated,
      `QuickString applied: ${generated.length} × ${inv.brand} ${inv.ratedAcPowerKw}kW`
    );
  };

  const handleAddInverter = () => {
    const inv = equipment.inverters.find((i) => i.id === quickInvId) ?? equipment.inverters[0];
    if (!inv) return;
    handleQuickInvChange(inv.id);
    const dcCable =
      equipment.cables.find((c) => c.category === 'dc-cable' && c.crossSectionMm2 >= 6) ??
      equipment.cables.find((c) => c.category === 'dc-cable');
    const acCable =
      equipment.cables.find((c) => c.category === 'ac-cable' && c.maxCurrentA >= inv.maxAcCurrentA) ??
      equipment.cables.find((c) => c.category === 'ac-cable');
    const vocCold =
      activePanel.vocV * (1 + (activePanel.tempCoeffVocPct / 100) * (project.climate.minTempC - 25));
    const maxSafe = Math.max(1, Math.floor((inv.maxDcVoltageV * 0.95) / vocCold));
    const usedNumbers = new Set(
      project.electrical.assignments
        .map((a) => {
          const match = /^INV-(\d+)$/i.exec(a.label.trim());
          return match ? parseInt(match[1], 10) : 0;
        })
        .filter((n) => n > 0)
    );
    let nextNum = 1;
    while (usedNumbers.has(nextNum)) {
      nextNum += 1;
    }
    const newItem: InverterAssignment = {
      id: `inv-assign-${Date.now()}`,
      inverterId: inv.id,
      label: `INV-${nextNum}`,
      modulesPerString: Math.min(maxSafe, Math.max(4, Math.round(inv.nominalDcVoltageV / activePanel.vmpV))),
      stringCount: Math.min(inv.mpptCount, 4),
      dcCableId: dcCable?.id ?? '',
      dcCableLengthM: 35,
      acCableId: acCable?.id ?? '',
      acCableLengthM: 25,
    };
    onUpdateAssignments([...project.electrical.assignments, newItem]);
  };

  const handleUpdateItem = (id: string, patch: Partial<InverterAssignment>) => {
    if (patch.inverterId && project.electrical.assignments[0]?.id === id) {
      handleQuickInvChange(patch.inverterId);
    }
    onUpdateAssignments(
      project.electrical.assignments.map((a) => (a.id === id ? {...a, ...patch} : a))
    );
  };

  const handleRemoveItem = (id: string) => {
    onUpdateAssignments(project.electrical.assignments.filter((a) => a.id !== id));
  };

  const handleFetchNasa = async () => {
    setFetchingClimate(true);
    setClimateMsg('');
    try {
      const climate = await fetchNasaPowerClimate(project.center.lat, project.center.lng);
      onUpdateClimate(climate);
      setClimateMsg('Loaded NASA POWER climatology.');
    } catch {
      setClimateMsg('Could not reach NASA POWER; using current values.');
    } finally {
      setFetchingClimate(false);
    }
  };

  const dcCables = equipment.cables.filter((c) => c.category === 'dc-cable');
  const acCables = equipment.cables.filter((c) => c.category === 'ac-cable');
  const previewInv = equipment.inverters.find((i) => i.id === quickInvId) ?? equipment.inverters[0];
  const vocCold =
    activePanel.vocV * (1 + (activePanel.tempCoeffVocPct / 100) * (project.climate.minTempC - 25));
  const vmpCold =
    activePanel.vmpV * (1 + (activePanel.tempCoeffVmpPct / 100) * (project.climate.minTempC - 25));
  const vmpHot =
    activePanel.vmpV *
    (1 + (activePanel.tempCoeffVmpPct / 100) * (project.climate.maxTempC + 25 - 25));
  const recMinStr = previewInv ? Math.max(1, Math.ceil(previewInv.mpptMinVoltageV / Math.max(1, vmpHot))) : 0;
  const recMaxStrVoc = previewInv
    ? Math.max(
        1,
        Math.floor(Math.min(previewInv.maxDcVoltageV, activePanel.maxSystemVoltageV) / Math.max(1, vocCold))
      )
    : 0;
  const recMaxStrMppt = previewInv
    ? Math.max(1, Math.floor(previewInv.mpptMaxVoltageV / Math.max(1, vmpCold)))
    : 0;
  const recMaxStr = previewInv ? Math.min(recMaxStrVoc, recMaxStrMppt) : 0;
  const recMaxPanelsPower = previewInv
    ? Math.floor((previewInv.maxDcPowerKw * 1000) / Math.max(1, activePanel.wattageW))
    : 0;

  return (
    <div className="space-y-4 text-xs">
      {/* System Electrical Summary */}
      <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">Electrical Summary</span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
              summary.overallStatus === 'error'
                ? 'text-red-600'
                : summary.overallStatus === 'warning'
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {summary.overallStatus === 'error' && <XCircle className="w-3.5 h-3.5" />}
            {summary.overallStatus === 'warning' && <AlertTriangle className="w-3.5 h-3.5" />}
            {summary.overallStatus === 'pass' && <CheckCircle2 className="w-3.5 h-3.5" />}
            {summary.overallStatus === 'pass'
              ? 'Valid'
              : summary.overallStatus === 'warning'
                ? 'Review'
                : 'Limit Error'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono tabular-nums text-[11px]">
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">DC Capacity</span>
            <span className="font-semibold text-slate-900">{summary.totalDcKw.toFixed(1)} kWp</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">AC Capacity</span>
            <span className="font-semibold text-slate-900">{summary.totalAcKw.toFixed(1)} kW</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">DC / AC Ratio</span>
            <span className="font-semibold text-slate-900">{summary.overallDcAcRatio.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">Strings</span>
            <span className="font-semibold text-slate-900">{summary.totalStrings}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">Assigned</span>
            <span className={summary.unassignedPanels !== 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {summary.totalAssignedPanels}/{summary.totalPanels}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-slate-500">Avg ΔV Loss</span>
            <span className="text-slate-800">
              {(summary.totalOhmicDcLossPct + summary.totalOhmicAcLossPct).toFixed(2)}%
            </span>
          </div>
        </div>
      </div>

      {/* Site Temperature & Design Recommendations (inspired by reference screenshot 1) */}
      <div className="border border-slate-200 rounded-md p-3 space-y-2.5 bg-white">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">Site Detail & Limits</span>
          <button
            onClick={handleFetchNasa}
            disabled={fetchingClimate}
            className="inline-flex items-center gap-1 text-[10.5px] font-medium text-blue-700 hover:text-blue-800"
          >
            <CloudDownload className="w-3 h-3" />
            {fetchingClimate ? 'Loading...' : 'NASA Temp'}
          </button>
        </div>
        {climateMsg && <p className="text-[10.5px] text-slate-500">{climateMsg}</p>}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10.5px] text-slate-500 mb-0.5">Min Temp (°C)</label>
            <input
              type="number"
              step="0.5"
              value={project.climate.minTempC}
              onChange={(e) =>
                onUpdateClimate({
                  ...project.climate,
                  minTempC: parseFloat(e.target.value) || 0,
                  source: 'manual',
                })
              }
              className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-500 mb-0.5">Max Temp (°C)</label>
            <input
              type="number"
              step="0.5"
              value={project.climate.maxTempC}
              onChange={(e) =>
                onUpdateClimate({
                  ...project.climate,
                  maxTempC: parseFloat(e.target.value) || 35,
                  source: 'manual',
                })
              }
              className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
            />
          </div>
        </div>
        {previewInv && (
          <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="font-medium text-slate-700">Design Recommendations</div>
            <div className="flex justify-between text-slate-600">
              <span>Panels / string range</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {recMinStr} – {recMaxStr}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Max panels / inv. power</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {recMaxPanelsPower}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Cold Voc / panel</span>
              <span className="font-mono text-slate-800 tabular-nums">
                {vocCold.toFixed(1)} V
              </span>
            </div>
            <p className="text-[10px] text-slate-500 pt-1 leading-snug">
              Estimated: assumes T<sub>cell</sub> = T<sub>max</sub> + 25°C, conductor ρ @ 70°C, PF 0.99, DC ampacity ≥ 1.25 × Isc.
            </p>
          </div>
        )}
      </div>

      {/* QuickString Auto-Configurator */}
      <div className="border border-amber-200 bg-amber-50/50 rounded-md p-3 space-y-2.5">
        <div className="flex items-center gap-1.5 font-semibold text-amber-900">
          <Zap className="w-3.5 h-3.5 text-amber-600" />
          QuickString Auto-Config
        </div>
        <select
          value={quickInvId}
          onChange={(e) => handleQuickInvChange(e.target.value)}
          className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-[11px]"
        >
          {equipment.inverters.map((inv) => (
            <option key={inv.id} value={inv.id}>
              {inv.brand} {inv.ratedAcPowerKw}kW ({inv.type === 'hybrid' ? 'Hybrid' : 'On-Grid'})
            </option>
          ))}
        </select>
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] text-slate-600">Target DC/AC</label>
          <input
            type="number"
            step="0.05"
            min="0.9"
            max="1.5"
            value={targetRatio}
            onChange={(e) => setTargetRatio(parseFloat(e.target.value) || 1.2)}
            className="w-20 px-2 py-1 border border-slate-200 rounded bg-white font-mono tabular-nums text-right"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleQuickString}
            disabled={summary.totalPanels === 0}
            title="Replaces current inverters with auto-sized units of the selected model"
            className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white font-semibold rounded text-[11px]"
          >
            Apply QuickString
          </button>
          <button
            onClick={handleAddInverter}
            title={
              previewInv
                ? `Adds one ${previewInv.brand} ${previewInv.ratedAcPowerKw}kW unit alongside existing inverters`
                : 'Adds one unit of the selected inverter'
            }
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded text-[11px]"
          >
            <Plus className="w-3 h-3" />
            Add Inverter
          </button>
        </div>
      </div>

      {/* Assigned Inverters & Stringing List */}
      <div className="space-y-2.5">
        <div className="font-semibold text-slate-800">
          Inverter & Stringing ({project.electrical.assignments.length})
        </div>
        {project.electrical.assignments.length === 0 && (
          <p className="text-[11px] text-slate-500">
            No inverters configured yet. Use QuickString or Add Inverter above.
          </p>
        )}
        {project.electrical.assignments.map((assign) => {
          const analysis = summary.analyses.find((a) => a.assignmentId === assign.id);
          return (
            <div
              key={assign.id}
              className="border border-slate-200 rounded-md bg-white p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{assign.label}</span>
                <div className="flex items-center gap-2">
                  {analysis && (
                    <span
                      className={`text-[10.5px] font-semibold font-mono ${
                        analysis.status === 'error'
                          ? 'text-red-600'
                          : analysis.status === 'warning'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      DC/AC {analysis.dcAcRatio.toFixed(2)}
                    </span>
                  )}
                  <button
                    onClick={() => handleRemoveItem(assign.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove inverter"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <select
                value={assign.inverterId}
                onChange={(e) => handleUpdateItem(assign.id, {inverterId: e.target.value})}
                className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white"
              >
                {equipment.inverters.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.brand} — {inv.model}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <label className="block text-slate-500 text-[10px]">Mods / String</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={assign.modulesPerString}
                    onChange={(e) =>
                      handleUpdateItem(assign.id, {
                        modulesPerString: Math.max(1, parseInt(e.target.value) || 1),
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-[10px]">No. of Strings</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={assign.stringCount}
                    onChange={(e) =>
                      handleUpdateItem(assign.id, {
                        stringCount: Math.max(1, parseInt(e.target.value) || 1),
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-[10px]">DC Cable</label>
                  <select
                    value={assign.dcCableId}
                    onChange={(e) => handleUpdateItem(assign.id, {dcCableId: e.target.value})}
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[10.5px]"
                  >
                    {dcCables.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.crossSectionMm2} mm² {c.conductorMaterial}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 text-[10px]">DC Run (m)</label>
                  <input
                    type="number"
                    min={1}
                    value={assign.dcCableLengthM}
                    onChange={(e) =>
                      handleUpdateItem(assign.id, {dcCableLengthM: Math.max(1, Number(e.target.value) || 1)})
                    }
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-[10px]">AC Cable</label>
                  <select
                    value={assign.acCableId}
                    onChange={(e) => handleUpdateItem(assign.id, {acCableId: e.target.value})}
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[10.5px]"
                  >
                    {acCables.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.crossSectionMm2} mm² {c.conductorMaterial}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 text-[10px]">AC Run (m)</label>
                  <input
                    type="number"
                    min={1}
                    value={assign.acCableLengthM}
                    onChange={(e) =>
                      handleUpdateItem(assign.id, {acCableLengthM: Math.max(1, Number(e.target.value) || 1)})
                    }
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
              </div>

              {analysis && (
                <div className="pt-1.5 border-t border-slate-100 space-y-1 text-[10.5px] font-mono tabular-nums text-slate-600">
                  <div className="flex justify-between">
                    <span className="font-sans">Voc (cold) / Vmp (hot)</span>
                    <span>
                      {analysis.vocStringMaxV.toFixed(0)}V / {analysis.vmpStringMinV.toFixed(0)}V
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans">DC / AC Voltage Drop</span>
                    <span>
                      {analysis.dcVoltageDropPct.toFixed(2)}% / {analysis.acVoltageDropPct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans">MPPT Peak Current</span>
                    <span>
                      {analysis.operatingCurrentPerMpptA.toFixed(1)}A (Isc {analysis.iscPerMpptA.toFixed(1)}A)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans">Rec. AC Breaker</span>
                    <span>{analysis.recommendedAcBreakerA} A MCCB</span>
                  </div>

                  {analysis.issues.length > 0 && (
                    <div className="pt-1.5 space-y-1 font-sans">
                      {analysis.issues.map((iss, idx) => (
                        <div
                          key={idx}
                          className={`text-[10.5px] px-2 py-1 rounded ${
                            iss.severity === 'error'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {iss.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
