import React, {useState} from 'react';
import {Edit3, Plus, RotateCcw, Trash2, X} from 'lucide-react';
import {
  AccessorySpec,
  CableSpec,
  EquipmentLibrary,
  InverterSpec,
  SolarPanelSpec,
} from '../types/solar';
import {
  convertUsdRateToPkr,
  convertUsdToPkr,
  formatPkr,
  formatPkrUnit,
  getStoredUsdToPkrRate,
} from '../utils/currency';

type LibTab = 'panels' | 'on-grid' | 'hybrid' | 'dc-cable' | 'ac-cable' | 'mounting' | 'accessory';

interface EquipmentLibraryViewProps {
  library: EquipmentLibrary;
  usdToPkrRate?: number;
  onUpdateLibrary: (next: EquipmentLibrary) => void;
  onResetDefaults: () => void;
}

const TABS: {id: LibTab; label: string}[] = [
  {id: 'panels', label: 'Solar Panels'},
  {id: 'on-grid', label: 'On-Grid Inverters'},
  {id: 'hybrid', label: 'Hybrid Inverters'},
  {id: 'dc-cable', label: 'DC Cables'},
  {id: 'ac-cable', label: 'AC Cables'},
  {id: 'mounting', label: 'Mounting'},
  {id: 'accessory', label: 'Accessories'},
];

export const EquipmentLibraryView: React.FC<EquipmentLibraryViewProps> = ({
  library,
  usdToPkrRate,
  onUpdateLibrary,
  onResetDefaults,
}) => {
  const [tab, setTab] = useState<LibTab>('panels');
  const [editPanel, setEditPanel] = useState<SolarPanelSpec | null>(null);
  const [editInverter, setEditInverter] = useState<InverterSpec | null>(null);
  const [editCable, setEditCable] = useState<CableSpec | null>(null);
  const [editAccessory, setEditAccessory] = useState<AccessorySpec | null>(null);

  const handleAdd = () => {
    const id = `eq-${Date.now()}`;
    const activeRate = usdToPkrRate ?? getStoredUsdToPkrRate();
    if (tab === 'panels') {
      setEditPanel({
        id,
        brand: '',
        model: '',
        wattageW: 580,
        widthMm: 1134,
        heightMm: 2278,
        thicknessMm: 30,
        efficiencyPct: 22.4,
        vocV: 51.0,
        vmpV: 42.5,
        iscA: 14.3,
        impA: 13.5,
        tempCoeffVocPct: -0.25,
        tempCoeffVmpPct: -0.32,
        tempCoeffPmaxPct: -0.29,
        noctC: 45,
        maxSystemVoltageV: 1500,
        pricePkr: convertUsdToPkr(115, activeRate),
        conversionRateUsed: activeRate,
        weightKg: 27.5,
        notes: '',
      });
    } else if (tab === 'on-grid' || tab === 'hybrid') {
      setEditInverter({
        id,
        brand: '',
        model: '',
        type: tab,
        ratedAcPowerKw: 50,
        maxDcPowerKw: 75,
        maxDcVoltageV: 1100,
        mpptMinVoltageV: 200,
        mpptMaxVoltageV: 1000,
        nominalDcVoltageV: 600,
        mpptCount: 4,
        stringsPerMppt: 2,
        maxInputCurrentPerMpptA: 30,
        maxIscPerMpptA: 40,
        phases: 3,
        acOutputVoltageV: 400,
        maxAcCurrentA: 72.2,
        maxEfficiencyPct: 98.5,
        euroEfficiencyPct: 98.0,
        pricePkr: convertUsdToPkr(2600, activeRate),
        conversionRateUsed: activeRate,
        dimensionsMm: '640 × 530 × 270',
        notes: '',
      });
    } else if (tab === 'dc-cable' || tab === 'ac-cable') {
      setEditCable({
        id,
        brand: '',
        model: '',
        category: tab,
        conductorMaterial: 'copper',
        crossSectionMm2: tab === 'dc-cable' ? 6 : 35,
        maxCurrentA: tab === 'dc-cable' ? 70 : 138,
        voltageRatingV: tab === 'dc-cable' ? 1500 : 1000,
        insulation: 'XLPE UV-resistant',
        pricePerMeterPkr: convertUsdToPkr(tab === 'dc-cable' ? 1.4 : 14.0, activeRate),
        conversionRateUsed: activeRate,
        notes: '',
      });
    } else {
      setEditAccessory({
        id,
        brand: '',
        model: '',
        category: tab,
        unit: tab === 'mounting' ? 'per Wp' : 'unit',
        specSummary: '',
        pricePkr:
          tab === 'mounting'
            ? convertUsdRateToPkr(0.06, activeRate)
            : convertUsdToPkr(250, activeRate),
        conversionRateUsed: activeRate,
        notes: '',
      });
    }
  };

  const savePanel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPanel) return;
    const exists = library.panels.some((p) => p.id === editPanel.id);
    onUpdateLibrary({
      ...library,
      panels: exists
        ? library.panels.map((p) => (p.id === editPanel.id ? editPanel : p))
        : [...library.panels, editPanel],
    });
    setEditPanel(null);
  };

  const saveInverter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInverter) return;
    const exists = library.inverters.some((i) => i.id === editInverter.id);
    onUpdateLibrary({
      ...library,
      inverters: exists
        ? library.inverters.map((i) => (i.id === editInverter.id ? editInverter : i))
        : [...library.inverters, editInverter],
    });
    setEditInverter(null);
  };

  const saveCable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCable) return;
    const exists = library.cables.some((c) => c.id === editCable.id);
    onUpdateLibrary({
      ...library,
      cables: exists
        ? library.cables.map((c) => (c.id === editCable.id ? editCable : c))
        : [...library.cables, editCable],
    });
    setEditCable(null);
  };

  const saveAccessory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAccessory) return;
    const exists = library.accessories.some((a) => a.id === editAccessory.id);
    onUpdateLibrary({
      ...library,
      accessories: exists
        ? library.accessories.map((a) => (a.id === editAccessory.id ? editAccessory : a))
        : [...library.accessories, editAccessory],
    });
    setEditAccessory(null);
  };

  return (
    <div className="flex-1 overflow-y-auto eng-scroll bg-[#f4f6f8] p-6 lg:p-8">
      <div className="max-w-[1320px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Solar Equipment Library
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Editable datasheets used directly by roof layout, electrical stringing, and simulation engines.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Defaults
            </button>
            <button
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
            >
              <Plus className="w-4 h-4" />
              Add Equipment
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto bg-slate-200/70 p-1 rounded-lg w-fit max-w-full">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            {tab === 'panels' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="px-4 py-2.5">Brand & Model</th>
                    <th className="px-3 py-2.5 text-right">Power</th>
                    <th className="px-3 py-2.5 text-right">Size (mm)</th>
                    <th className="px-3 py-2.5 text-right">Voc / Vmp</th>
                    <th className="px-3 py-2.5 text-right">Isc / Imp</th>
                    <th className="px-3 py-2.5 text-right">β Voc</th>
                    <th className="px-3 py-2.5 text-right">Eff.</th>
                    <th className="px-3 py-2.5 text-right">Price (PKR)</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {library.panels.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{p.brand}</div>
                        <div className="text-slate-500">{p.model}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                        {p.wattageW} W
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                        {p.widthMm}×{p.heightMm}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {p.vocV} / {p.vmpV} V
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {p.iscA} / {p.impA} A
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                        {p.tempCoeffVocPct}%/°C
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {p.efficiencyPct}%
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatPkr(p.pricePkr)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => setEditPanel({...p})}
                          className="p-1.5 text-slate-500 hover:text-amber-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            onUpdateLibrary({
                              ...library,
                              panels: library.panels.filter((x) => x.id !== p.id),
                            })
                          }
                          disabled={library.panels.length <= 1}
                          className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(tab === 'on-grid' || tab === 'hybrid') && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="px-4 py-2.5">Brand & Model</th>
                    <th className="px-3 py-2.5 text-right">Rated AC</th>
                    <th className="px-3 py-2.5 text-right">Max DC V</th>
                    <th className="px-3 py-2.5 text-right">MPPT Range</th>
                    <th className="px-3 py-2.5 text-right">MPPTs</th>
                    <th className="px-3 py-2.5 text-right">Max I / Isc</th>
                    <th className="px-3 py-2.5 text-right">Eff.</th>
                    <th className="px-3 py-2.5 text-right">Price (PKR)</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {library.inverters
                    .filter((i) => i.type === tab)
                    .map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{inv.brand}</div>
                          <div className="text-slate-500">{inv.model}</div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                          {inv.ratedAcPowerKw} kW
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {inv.maxDcVoltageV} V
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                          {inv.mpptMinVoltageV}–{inv.mpptMaxVoltageV} V
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {inv.mpptCount} × {inv.stringsPerMppt}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {inv.maxInputCurrentPerMpptA} / {inv.maxIscPerMpptA} A
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {inv.maxEfficiencyPct}%
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatPkr(inv.pricePkr)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditInverter({...inv})}
                            className="p-1.5 text-slate-500 hover:text-amber-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              onUpdateLibrary({
                                ...library,
                                inverters: library.inverters.filter((x) => x.id !== inv.id),
                              })
                            }
                            disabled={library.inverters.length <= 1}
                            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {(tab === 'dc-cable' || tab === 'ac-cable') && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="px-4 py-2.5">Brand & Model</th>
                    <th className="px-3 py-2.5">Material</th>
                    <th className="px-3 py-2.5 text-right">Size (mm²)</th>
                    <th className="px-3 py-2.5 text-right">Ampacity</th>
                    <th className="px-3 py-2.5 text-right">Voltage Rating</th>
                    <th className="px-3 py-2.5 text-right">Price / m (PKR)</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {library.cables
                    .filter((c) => c.category === tab)
                    .map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.brand}</div>
                          <div className="text-slate-500">{c.model}</div>
                        </td>
                        <td className="px-3 py-3 capitalize">{c.conductorMaterial}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {c.crossSectionMm2} mm²
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {c.maxCurrentA} A
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {c.voltageRatingV} V
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatPkrUnit(c.pricePerMeterPkr)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditCable({...c})}
                            className="p-1.5 text-slate-500 hover:text-amber-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              onUpdateLibrary({
                                ...library,
                                cables: library.cables.filter((x) => x.id !== c.id),
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {(tab === 'mounting' || tab === 'accessory') && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="px-4 py-2.5">Brand & Model</th>
                    <th className="px-3 py-2.5">Specifications</th>
                    <th className="px-3 py-2.5">Unit</th>
                    <th className="px-3 py-2.5 text-right">Price (PKR)</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {library.accessories
                    .filter((a) => a.category === tab)
                    .map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{a.brand}</div>
                          <div className="text-slate-500">{a.model}</div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">{a.specSummary}</td>
                        <td className="px-3 py-3 text-slate-600">{a.unit}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatPkrUnit(a.pricePkr)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditAccessory({...a})}
                            className="p-1.5 text-slate-500 hover:text-amber-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              onUpdateLibrary({
                                ...library,
                                accessories: library.accessories.filter((x) => x.id !== a.id),
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Solar Panel Modal */}
      {editPanel && (
        <EquipmentModal title="Solar Module Datasheet" onClose={() => setEditPanel(null)} onSubmit={savePanel}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <Field label="Brand" value={editPanel.brand} onChange={(v) => setEditPanel({...editPanel, brand: v})} required />
            <div className="col-span-2">
              <Field label="Model" value={editPanel.model} onChange={(v) => setEditPanel({...editPanel, model: v})} required />
            </div>
            <NumField label="Rated Power (W)" value={editPanel.wattageW} onChange={(v) => setEditPanel({...editPanel, wattageW: v})} />
            <NumField label="Width (mm)" value={editPanel.widthMm} onChange={(v) => setEditPanel({...editPanel, widthMm: v})} />
            <NumField label="Height (mm)" value={editPanel.heightMm} onChange={(v) => setEditPanel({...editPanel, heightMm: v})} />
            <NumField label="Voc STC (V)" value={editPanel.vocV} step="0.01" onChange={(v) => setEditPanel({...editPanel, vocV: v})} />
            <NumField label="Vmp STC (V)" value={editPanel.vmpV} step="0.01" onChange={(v) => setEditPanel({...editPanel, vmpV: v})} />
            <NumField label="Efficiency (%)" value={editPanel.efficiencyPct} step="0.1" onChange={(v) => setEditPanel({...editPanel, efficiencyPct: v})} />
            <NumField label="Isc STC (A)" value={editPanel.iscA} step="0.01" onChange={(v) => setEditPanel({...editPanel, iscA: v})} />
            <NumField label="Imp STC (A)" value={editPanel.impA} step="0.01" onChange={(v) => setEditPanel({...editPanel, impA: v})} />
            <NumField label="Max Sys V" value={editPanel.maxSystemVoltageV} onChange={(v) => setEditPanel({...editPanel, maxSystemVoltageV: v})} />
            <NumField label="β Voc (%/°C)" value={editPanel.tempCoeffVocPct} step="0.01" onChange={(v) => setEditPanel({...editPanel, tempCoeffVocPct: v})} />
            <NumField label="β Vmp (%/°C)" value={editPanel.tempCoeffVmpPct} step="0.01" onChange={(v) => setEditPanel({...editPanel, tempCoeffVmpPct: v})} />
            <NumField label="β Pmax (%/°C)" value={editPanel.tempCoeffPmaxPct} step="0.01" onChange={(v) => setEditPanel({...editPanel, tempCoeffPmaxPct: v})} />
            <NumField label="NOCT (°C)" value={editPanel.noctC} onChange={(v) => setEditPanel({...editPanel, noctC: v})} />
            <NumField label="Weight (kg)" value={editPanel.weightKg} step="0.1" onChange={(v) => setEditPanel({...editPanel, weightKg: v})} />
            <NumField label="Unit Price (PKR / Rs.)" value={editPanel.pricePkr} step="1" onChange={(v) => setEditPanel({...editPanel, pricePkr: v})} />
            <div className="col-span-2 sm:col-span-3">
              <Field label="Product Notes" value={editPanel.notes} onChange={(v) => setEditPanel({...editPanel, notes: v})} />
            </div>
          </div>
        </EquipmentModal>
      )}

      {/* Inverter Modal */}
      {editInverter && (
        <EquipmentModal title="Inverter Datasheet" onClose={() => setEditInverter(null)} onSubmit={saveInverter}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <Field label="Brand" value={editInverter.brand} onChange={(v) => setEditInverter({...editInverter, brand: v})} required />
            <div className="col-span-2">
              <Field label="Model" value={editInverter.model} onChange={(v) => setEditInverter({...editInverter, model: v})} required />
            </div>
            <NumField label="Rated AC (kW)" value={editInverter.ratedAcPowerKw} step="0.1" onChange={(v) => setEditInverter({...editInverter, ratedAcPowerKw: v})} />
            <NumField label="Max DC (kW)" value={editInverter.maxDcPowerKw} step="0.1" onChange={(v) => setEditInverter({...editInverter, maxDcPowerKw: v})} />
            <NumField label="Max DC V" value={editInverter.maxDcVoltageV} onChange={(v) => setEditInverter({...editInverter, maxDcVoltageV: v})} />
            <NumField label="MPPT Min (V)" value={editInverter.mpptMinVoltageV} onChange={(v) => setEditInverter({...editInverter, mpptMinVoltageV: v})} />
            <NumField label="MPPT Max (V)" value={editInverter.mpptMaxVoltageV} onChange={(v) => setEditInverter({...editInverter, mpptMaxVoltageV: v})} />
            <NumField label="Nominal DC (V)" value={editInverter.nominalDcVoltageV} onChange={(v) => setEditInverter({...editInverter, nominalDcVoltageV: v})} />
            <NumField label="MPPT Count" value={editInverter.mpptCount} onChange={(v) => setEditInverter({...editInverter, mpptCount: Math.max(1, v)})} />
            <NumField label="Strings / MPPT" value={editInverter.stringsPerMppt} onChange={(v) => setEditInverter({...editInverter, stringsPerMppt: Math.max(1, v)})} />
            <NumField label="Max I / MPPT (A)" value={editInverter.maxInputCurrentPerMpptA} step="0.1" onChange={(v) => setEditInverter({...editInverter, maxInputCurrentPerMpptA: v})} />
            <NumField label="Max Isc / MPPT (A)" value={editInverter.maxIscPerMpptA} step="0.1" onChange={(v) => setEditInverter({...editInverter, maxIscPerMpptA: v})} />
            <NumField label="AC Voltage (V)" value={editInverter.acOutputVoltageV} onChange={(v) => setEditInverter({...editInverter, acOutputVoltageV: v})} />
            <NumField label="Max AC (A)" value={editInverter.maxAcCurrentA} step="0.1" onChange={(v) => setEditInverter({...editInverter, maxAcCurrentA: v})} />
            <NumField label="Max Eff (%)" value={editInverter.maxEfficiencyPct} step="0.1" onChange={(v) => setEditInverter({...editInverter, maxEfficiencyPct: v})} />
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phases</label>
              <select
                value={editInverter.phases}
                onChange={(e) => setEditInverter({...editInverter, phases: Number(e.target.value) as 1 | 3})}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              >
                <option value={3}>3-Phase</option>
                <option value={1}>1-Phase</option>
              </select>
            </div>
            <NumField label="Unit Price (PKR / Rs.)" value={editInverter.pricePkr} step="1" onChange={(v) => setEditInverter({...editInverter, pricePkr: v})} />
          </div>
        </EquipmentModal>
      )}

      {/* Cable Modal */}
      {editCable && (
        <EquipmentModal title="Cable Specification" onClose={() => setEditCable(null)} onSubmit={saveCable}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Field label="Brand" value={editCable.brand} onChange={(v) => setEditCable({...editCable, brand: v})} required />
            <Field label="Model" value={editCable.model} onChange={(v) => setEditCable({...editCable, model: v})} required />
            <div>
              <label className="block font-medium text-slate-700 mb-1">Conductor</label>
              <select
                value={editCable.conductorMaterial}
                onChange={(e) => setEditCable({...editCable, conductorMaterial: e.target.value as 'copper' | 'aluminum'})}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              >
                <option value="copper">Copper</option>
                <option value="aluminum">Aluminum</option>
              </select>
            </div>
            <NumField label="Cross Section (mm²)" value={editCable.crossSectionMm2} step="0.5" onChange={(v) => setEditCable({...editCable, crossSectionMm2: v})} />
            <NumField label="Max Current (A)" value={editCable.maxCurrentA} onChange={(v) => setEditCable({...editCable, maxCurrentA: v})} />
            <NumField label="Voltage Rating (V)" value={editCable.voltageRatingV} onChange={(v) => setEditCable({...editCable, voltageRatingV: v})} />
            <NumField label="Price / meter (PKR / Rs.)" value={editCable.pricePerMeterPkr} step="0.01" onChange={(v) => setEditCable({...editCable, pricePerMeterPkr: v})} />
            <Field label="Insulation" value={editCable.insulation} onChange={(v) => setEditCable({...editCable, insulation: v})} />
          </div>
        </EquipmentModal>
      )}

      {/* Mounting / Accessory Modal */}
      {editAccessory && (
        <EquipmentModal title="Mounting / Accessory" onClose={() => setEditAccessory(null)} onSubmit={saveAccessory}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Field label="Brand" value={editAccessory.brand} onChange={(v) => setEditAccessory({...editAccessory, brand: v})} required />
            <Field label="Model" value={editAccessory.model} onChange={(v) => setEditAccessory({...editAccessory, model: v})} required />
            <Field label="Unit (e.g. per Wp, unit)" value={editAccessory.unit} onChange={(v) => setEditAccessory({...editAccessory, unit: v})} />
            <NumField label="Price (PKR / Rs.)" value={editAccessory.pricePkr} step="0.01" onChange={(v) => setEditAccessory({...editAccessory, pricePkr: v})} />
            <div className="col-span-2">
              <Field label="Spec Summary" value={editAccessory.specSummary} onChange={(v) => setEditAccessory({...editAccessory, specSummary: v})} />
            </div>
            <div className="col-span-2">
              <Field label="Notes" value={editAccessory.notes} onChange={(v) => setEditAccessory({...editAccessory, notes: v})} />
            </div>
          </div>
        </EquipmentModal>
      )}
    </div>
  );
};

const EquipmentModal: React.FC<{
  title: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}> = ({title, onClose, onSubmit, children}) => (
  <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
    <form
      onSubmit={onSubmit}
      className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 max-h-[75vh] overflow-y-auto eng-scroll">{children}</div>
      <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
        >
          Save Product
        </button>
      </div>
    </form>
  </div>
);

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (val: string) => void;
  required?: boolean;
}> = ({label, value, onChange, required}) => (
  <div>
    <label className="block font-medium text-slate-700 mb-1">{label}</label>
    <input
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30"
    />
  </div>
);

const NumField: React.FC<{
  label: string;
  value: number;
  step?: string;
  onChange: (val: number) => void;
}> = ({label, value, step = '1', onChange}) => (
  <div>
    <label className="block font-medium text-slate-700 mb-1">{label}</label>
    <input
      type="number"
      step={step}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/30"
    />
  </div>
);
