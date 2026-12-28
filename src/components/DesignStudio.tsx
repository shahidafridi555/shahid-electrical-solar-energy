import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  BarChart3,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  Grid3X3,
  Hand,
  Lock,
  MousePointer2,
  Move,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  ShieldAlert,
  Square,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react';
import {
  AlignmentMode,
  Customer,
  EquipmentLibrary,
  LatLng,
  PanelOrientation,
  PlacedPanel,
  RoofSection,
  SolarProject,
} from '../types/solar';
import {
  autoFillRoofPanels,
  buildRectangleRoof,
  calculateGcrAndSpanRise,
  calculatePolygonAreaM2,
  getPanelFootprintM,
  latLngToLocal,
  localToLatLng,
} from '../utils/solarGeo';
import {summarizeSystemElectrical} from '../utils/electricalCalc';
import {runSolarSimulation} from '../utils/solarSim';
import {generateProjectPdfReport} from '../utils/pdfReport';
import {formatPkr} from '../utils/currency';
import {MapCaptureOptions} from '../utils/satelliteCapture';
import {EditorToolMode, SatelliteMapEditor} from './SatelliteMapEditor';
import {SingleLineDiagram} from './SingleLineDiagram';
import {ElectricalPanel} from './ElectricalPanel';
import {SimulationView} from './SimulationView';

type SidebarTab = 'mechanical' | 'keepouts' | 'electrical' | 'simulation';
type CanvasView = 'map' | 'sld' | 'simulation';

interface DesignStudioProps {
  project: SolarProject;
  customer?: Customer;
  equipment: EquipmentLibrary;
  onSaveProject: (updated: SolarProject, pushHistory?: boolean, actionNote?: string) => void;
  onBackToProjects: () => void;
  onLockNow?: () => void;
}

const GROUP_COLORS = ['#2563eb', '#0284c7', '#4f46e5', '#0f766e', '#7c3aed', '#1d4ed8'];

export const DesignStudio: React.FC<DesignStudioProps> = ({
  project,
  customer,
  equipment,
  onSaveProject,
  onBackToProjects,
  onLockNow,
}) => {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('mechanical');
  const [canvasView, setCanvasView] = useState<CanvasView>('map');
  const [toolMode, setToolMode] = useState<EditorToolMode>('select');
  const [activeRoofId, setActiveRoofId] = useState<string | null>(project.roofs[0]?.id ?? null);
  const [activeKeepoutId, setActiveKeepoutId] = useState<string | null>(null);
  const [selectedPanelIds, setSelectedPanelIds] = useState<Set<string>>(new Set());
  const [activeGroupId, setActiveGroupId] = useState<string>(
    project.panelGroups[0]?.id ?? 'grp-default'
  );
  const [showPanels, setShowPanels] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [savedNotice, setSavedNotice] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<{kind: 'ok' | 'warn'; text: string} | null>(null);
  const [mapViewState, setMapViewState] = useState<MapCaptureOptions>({
    center: project.center,
    zoom: project.zoom || 19,
    basemap: 'satellite',
  });
  const [selectedQuickInvId, setSelectedQuickInvId] = useState<string>(
    () => project.electrical.assignments[0]?.inverterId ?? equipment.inverters[0]?.id ?? ''
  );

  useEffect(() => {
    const assignedId = project.electrical.assignments[0]?.inverterId;
    if (assignedId && equipment.inverters.some((i) => i.id === assignedId)) {
      setSelectedQuickInvId(assignedId);
    } else {
      setSelectedQuickInvId(equipment.inverters[0]?.id ?? '');
    }
  }, [project.id]);

  // Manual rectangular roof dimensions form
  const [rectWidthM, setRectWidthM] = useState(40);
  const [rectLengthM, setRectLengthM] = useState(25);
  const [newGroupName, setNewGroupName] = useState('');
  const [customRotateDeg, setCustomRotateDeg] = useState(180);

  // Undo / Redo snapshot stacks (in-session CAD history)
  const [undoStack, setUndoStack] = useState<SolarProject[]>([]);
  const [redoStack, setRedoStack] = useState<SolarProject[]>([]);

  const commitChange = (next: SolarProject, actionNote?: string) => {
    setUndoStack((prev) => [...prev.slice(-39), project]);
    setRedoStack([]);
    onSaveProject(next, true, actionNote);
    setSavedNotice('Saved');
    window.setTimeout(() => setSavedNotice(''), 1400);
  };

  const applyLiveChange = (next: SolarProject) => {
    onSaveProject(next, false);
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setPdfNotice(null);
    try {
      const result = await generateProjectPdfReport({
        project,
        customer,
        equipment,
        electrical: electricalSummary,
        simulation,
        mapOptions: mapViewState,
      });
      if (!result.satelliteIncluded) {
        setPdfNotice({
          kind: 'warn',
          text:
            result.satelliteWarning ||
            'Satellite imagery could not be captured. PDF exported with a warning notice and the full Technical Roof Layout schematic.',
        });
      } else if (result.satellitePartial) {
        setPdfNotice({
          kind: 'warn',
          text:
            result.satelliteWarning ||
            'Partial satellite imagery captured. PDF also includes the full Technical Roof Layout schematic.',
        });
      } else {
        setPdfNotice({
          kind: 'ok',
          text: `PDF exported with Satellite Roof View (${result.basemap}, zoom ${result.zoomUsed}) and Technical Roof Layout.`,
        });
      }
    } catch {
      setPdfNotice({
        kind: 'warn',
        text: 'Failed to export PDF report. Please try again.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, project]);
    onSaveProject(prev, false);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, project]);
    onSaveProject(next, false);
  };

  const activeRoof = project.roofs.find((r) => r.id === activeRoofId) ?? null;
  const activePanelSpec = useMemo(() => {
    const pid = activeRoof?.rules.panelId ?? project.roofs[0]?.rules.panelId;
    return equipment.panels.find((p) => p.id === pid) ?? equipment.panels[0];
  }, [activeRoof, project.roofs, equipment.panels]);

  const totalDcKw = useMemo(
    () => project.panels.reduce((s, pn) => s + pn.wattageW, 0) / 1000,
    [project.panels]
  );

  const electricalSummary = useMemo(
    () =>
      summarizeSystemElectrical(
        project.panels.length,
        totalDcKw,
        project.electrical.assignments,
        equipment.inverters,
        activePanelSpec,
        equipment.cables,
        project.climate
      ),
    [project.panels.length, totalDcKw, project.electrical.assignments, equipment.inverters, activePanelSpec, equipment.cables, project.climate]
  );

  const simulation = useMemo(() => {
    const avgInvEff =
      electricalSummary.analyses.length > 0
        ? electricalSummary.analyses.reduce((s, a) => s + a.inverter.maxEfficiencyPct, 0) /
          electricalSummary.analyses.length
        : equipment.inverters[0]?.maxEfficiencyPct ?? 98.2;
    const primaryRules = project.roofs[0]?.rules;
    return runSolarSimulation({
      dcCapacityKw: totalDcKw,
      lat: project.center.lat,
      tiltDeg: primaryRules?.tiltDeg ?? 10,
      azimuthDeg: primaryRules?.azimuthDeg ?? (project.center.lat >= 0 ? 180 : 0),
      climate: project.climate,
      losses: project.losses,
      panel: activePanelSpec,
      inverterEfficiencyPct: avgInvEff,
      tariffPkrPerKwh: project.tariffPkrPerKwh,
      dcAcRatio: electricalSummary.overallDcAcRatio || 1.2,
    });
  }, [totalDcKw, project, activePanelSpec, electricalSummary, equipment.inverters]);

  // Refill active roof panels respecting boundary, setback, and keepouts
  const refillRoof = (roof: RoofSection, baseProject: SolarProject, note?: string) => {
    const spec =
      equipment.panels.find((p) => p.id === roof.rules.panelId) ?? equipment.panels[0];
    const generated = autoFillRoofPanels(
      roof,
      baseProject.keepouts,
      spec,
      baseProject.center,
      activeGroupId
    );
    const otherPanels = baseProject.panels.filter((p) => p.roofId !== roof.id);
    const nextRoofs = baseProject.roofs.map((r) => (r.id === roof.id ? roof : r));
    commitChange(
      {...baseProject, roofs: nextRoofs, panels: [...otherPanels, ...generated]},
      note ?? `Auto-filled ${roof.name}: ${generated.length} panels`
    );
  };

  const handleFinishDrawRoof = (points: LatLng[]) => {
    const newRoof: RoofSection = {
      id: `roof-${Date.now()}`,
      name: `Roof Section ${project.roofs.length + 1}`,
      points,
      visible: true,
      rules: {
        panelId: activePanelSpec.id,
        orientation: 'landscape',
        rowSpacingM: 0.65,
        moduleSpacingM: 0.04,
        setbackM: 1.5,
        azimuthDeg: project.center.lat >= 0 ? 180 : 0,
        tiltDeg: 10,
        rackingType: 'Fixed Tilt Racking',
        heightM: 10,
        alignment: 'center',
      },
    };
    const nextProj = {...project, roofs: [...project.roofs, newRoof]};
    setActiveRoofId(newRoof.id);
    setToolMode('select');
    refillRoof(newRoof, nextProj, `Drew ${newRoof.name}`);
  };

  const handleCreateRectRoof = () => {
    const pts = buildRectangleRoof(project.center, rectWidthM, rectLengthM, 180);
    handleFinishDrawRoof(pts);
  };

  const handleFinishDrawKeepout = (points: LatLng[]) => {
    const newKo = {
      id: `ko-${Date.now()}`,
      name: `Obstruction ${project.keepouts.length + 1}`,
      points,
      heightM: 1.5,
      setbackM: 0.8,
    };
    const nextProj = {...project, keepouts: [...project.keepouts, newKo]};
    setActiveKeepoutId(newKo.id);
    setToolMode('select');
    // Re-run auto-fill on affected roofs so panels respect the new keepout automatically
    let updatedPanels = [...project.panels];
    for (const r of nextProj.roofs) {
      const spec = equipment.panels.find((p) => p.id === r.rules.panelId) ?? equipment.panels[0];
      const manual = updatedPanels.filter((p) => p.roofId === r.id && p.isManual);
      const auto = autoFillRoofPanels(r, nextProj.keepouts, spec, nextProj.center, activeGroupId);
      updatedPanels = [
        ...updatedPanels.filter((p) => p.roofId !== r.id),
        ...manual,
        ...auto,
      ];
    }
    commitChange({...nextProj, panels: updatedPanels}, `Added keepout: ${newKo.name}`);
  };

  const handlePlaceManualPanel = (latLng: LatLng) => {
    const targetRoofId = activeRoofId ?? project.roofs[0]?.id ?? 'manual';
    const rules = activeRoof?.rules;
    const effW = rules?.customWidthMm ?? activePanelSpec.widthMm;
    const effH = rules?.customHeightMm ?? activePanelSpec.heightMm;
    const effWatt = rules?.customWattageW ?? activePanelSpec.wattageW;
    const orient = rules?.orientation ?? 'landscape';
    const tilt = rules?.tiltDeg ?? 10;
    const az = rules?.azimuthDeg ?? (project.center.lat >= 0 ? 180 : 0);
    const fp = getPanelFootprintM(effW, effH, orient, tilt);

    const panel: PlacedPanel = {
      id: `mp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      roofId: targetRoofId,
      groupId: activeGroupId,
      center: latLng,
      widthM: fp.widthM,
      heightM: fp.heightM,
      rotationDeg: az,
      wattageW: effWatt,
      panelId: activePanelSpec.id,
      orientation: orient,
      isManual: true,
    };
    commitChange({...project, panels: [...project.panels, panel]}, 'Placed manual panel');
  };

  const handleMoveSelectedPanels = (deltaLocal: {x: number; y: number}, commit: boolean) => {
    if (commit) {
      commitChange(project, 'Moved selected panels');
      return;
    }
    if (selectedPanelIds.size === 0) return;
    const updated = project.panels.map((p) => {
      if (!selectedPanelIds.has(p.id)) return p;
      const cur = latLngToLocal(p.center, project.center);
      return {...p, center: localToLatLng({x: cur.x + deltaLocal.x, y: cur.y + deltaLocal.y}, project.center), isManual: true};
    });
    applyLiveChange({...project, panels: updated});
  };

  const handleMoveRoof = (roofId: string, deltaLocal: {x: number; y: number}, commit: boolean) => {
    if (commit) {
      commitChange(project, 'Repositioned roof polygon');
      return;
    }
    const updatedRoofs = project.roofs.map((r) => {
      if (r.id !== roofId) return r;
      return {
        ...r,
        points: r.points.map((pt) => {
          const cur = latLngToLocal(pt, project.center);
          return localToLatLng({x: cur.x + deltaLocal.x, y: cur.y + deltaLocal.y}, project.center);
        }),
      };
    });
    const updatedPanels = project.panels.map((p) => {
      if (p.roofId !== roofId) return p;
      const cur = latLngToLocal(p.center, project.center);
      return {...p, center: localToLatLng({x: cur.x + deltaLocal.x, y: cur.y + deltaLocal.y}, project.center)};
    });
    applyLiveChange({...project, roofs: updatedRoofs, panels: updatedPanels});
  };

  const handleRotateSelected = (deltaDeg: number) => {
    if (selectedPanelIds.size === 0) return;
    const updated = project.panels.map((p) => {
      if (!selectedPanelIds.has(p.id)) return p;
      const nextRot = ((p.rotationDeg + deltaDeg) % 360 + 360) % 360;
      return {...p, rotationDeg: nextRot, isManual: true};
    });
    commitChange({...project, panels: updated}, `Rotated ${selectedPanelIds.size} panels`);
  };

  const handleSetSelectedRotation = (deg: number) => {
    if (selectedPanelIds.size === 0) return;
    const normalized = ((deg % 360) + 360) % 360;
    const updated = project.panels.map((p) =>
      selectedPanelIds.has(p.id) ? {...p, rotationDeg: normalized, isManual: true} : p
    );
    commitChange({...project, panels: updated}, `Set panel rotation to ${normalized}°`);
  };

  const handleDuplicateSelected = () => {
    if (selectedPanelIds.size === 0) return;
    const clones: PlacedPanel[] = [];
    const newIds = new Set<string>();
    project.panels.forEach((p) => {
      if (!selectedPanelIds.has(p.id)) return;
      const loc = latLngToLocal(p.center, project.center);
      const id = `cp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      newIds.add(id);
      clones.push({
        ...p,
        id,
        center: localToLatLng({x: loc.x + p.widthM + 0.15, y: loc.y}, project.center),
        isManual: true,
      });
    });
    setSelectedPanelIds(newIds);
    commitChange({...project, panels: [...project.panels, ...clones]}, `Duplicated ${clones.length} panels`);
  };

  const handleDeleteSelected = () => {
    if (selectedPanelIds.size === 0) return;
    const remaining = project.panels.filter((p) => !selectedPanelIds.has(p.id));
    setSelectedPanelIds(new Set());
    commitChange({...project, panels: remaining}, `Deleted ${selectedPanelIds.size} panels`);
  };

  const handleUpdateRoofRule = <K extends keyof RoofSection['rules']>(
    roofId: string,
    key: K,
    value: RoofSection['rules'][K]
  ) => {
    const roof = project.roofs.find((r) => r.id === roofId);
    if (!roof) return;
    const nextRoof: RoofSection = {
      ...roof,
      rules: {...roof.rules, [key]: value},
    };
    const nextRoofs = project.roofs.map((r) => (r.id === roofId ? nextRoof : r));
    applyLiveChange({...project, roofs: nextRoofs});
  };

  const handleDeleteRoof = (roofId: string) => {
    const nextRoofs = project.roofs.filter((r) => r.id !== roofId);
    const nextPanels = project.panels.filter((p) => p.roofId !== roofId);
    setActiveRoofId(nextRoofs[0]?.id ?? null);
    commitChange({...project, roofs: nextRoofs, panels: nextPanels}, 'Deleted roof section');
  };

  const handleAddGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;
    const color = GROUP_COLORS[project.panelGroups.length % GROUP_COLORS.length];
    const grp = {id: `grp-${Date.now()}`, name, color};
    setActiveGroupId(grp.id);
    setNewGroupName('');
    commitChange({...project, panelGroups: [...project.panelGroups, grp]});
  };

  const gcrInfo = activeRoof
    ? calculateGcrAndSpanRise(
        activeRoof.rules.customWidthMm ?? activePanelSpec.widthMm,
        activeRoof.rules.customHeightMm ?? activePanelSpec.heightMm,
        activeRoof.rules
      )
    : null;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Studio Top Bar (inspired by HelioScope dark engineering toolbar) */}
      <header className="h-12 bg-[#1c2127] text-slate-100 border-b border-slate-800 px-3 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBackToProjects}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-700/70 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Projects
          </button>
          <span className="h-5 w-px bg-slate-700 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate max-w-[260px]">
              {project.name}
            </div>
            <div className="text-[10.5px] text-slate-400 font-mono tabular-nums truncate">
              {project.panels.length.toLocaleString()} modules · {totalDcKw.toFixed(1)} kWp DC · {electricalSummary.totalAcKw.toFixed(0)} kW AC
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Undo / Redo */}
          <div className="flex items-center bg-slate-800 rounded border border-slate-700 overflow-hidden">
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo"
              className="p-1.5 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="p-1.5 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border-l border-slate-700"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Map / SLD / Simulation Switcher */}
          <div className="flex items-center bg-slate-800 rounded border border-slate-700 p-0.5 text-[11px] font-medium">
            {([
              ['map', 'Map'],
              ['sld', 'SLD'],
              ['simulation', 'Yield'],
            ] as const).map(([v, label]) => (
              <button
                key={v}
                onClick={() => {
                  setCanvasView(v);
                  if (v === 'simulation') setSidebarTab('simulation');
                }}
                className={`px-2.5 py-1 rounded transition-colors ${
                  canvasView === v ? 'bg-amber-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-700 hover:bg-slate-600 disabled:opacity-60 text-white rounded whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? 'Exporting...' : 'PDF'}
          </button>

          <button
            onClick={() => commitChange(project, 'Manual save')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white rounded whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {savedNotice || 'Save'}
          </button>

          {onLockNow && (
            <button
              onClick={onLockNow}
              title="Lock Workspace Now"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">Lock</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Engineering Inspector Panel */}
        <aside className="w-[312px] bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-hidden">
          {/* 4-Icon Section Tabs (HelioScope workflow) */}
          <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 shrink-0">
            {([
              {id: 'mechanical', label: 'Mechanical', icon: Grid3X3},
              {id: 'keepouts', label: 'Keepouts', icon: ShieldAlert},
              {id: 'electrical', label: 'Electrical', icon: Zap},
              {id: 'simulation', label: 'Yield', icon: BarChart3},
            ] as const).map(({id, label, icon: Icon}) => (
              <button
                key={id}
                onClick={() => {
                  setSidebarTab(id);
                  if (id === 'simulation') setCanvasView('simulation');
                  else if (canvasView === 'simulation') setCanvasView('map');
                }}
                className={`py-2.5 flex flex-col items-center gap-1 text-[10.5px] font-medium border-b-2 transition-colors ${
                  sidebarTab === id
                    ? 'border-amber-600 text-amber-700 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>

          {/* Drawing & CAD Action Toolbar */}
          {canvasView === 'map' && (
            <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-1 shrink-0">
              <div className="flex items-center gap-1">
                {([
                  {m: 'select', label: 'Select / Edit', icon: MousePointer2},
                  {m: 'draw-roof', label: 'Draw Roof Polygon', icon: Square},
                  {m: 'draw-keepout', label: 'Draw Keepout', icon: ShieldAlert},
                  {m: 'place-panel', label: 'Place Single Panel', icon: Plus},
                  {m: 'move-roof', label: 'Move Roof Section', icon: Hand},
                ] as const).map(({m, label, icon: Icon}) => (
                  <button
                    key={m}
                    title={label}
                    onClick={() => setToolMode(m)}
                    className={`p-1.5 rounded border transition-colors ${
                      toolMode === m
                        ? 'bg-amber-100 border-amber-500 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowPanels((v) => !v)}
                  title={showPanels ? 'Hide panels' : 'Show panels'}
                  className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  {showPanels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => setShowLabels((v) => !v)}
                  title="Toggle dimension labels"
                  className={`px-1.5 py-1 rounded border text-[10px] font-semibold ${
                    showLabels
                      ? 'bg-slate-800 border-slate-800 text-white'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  m
                </button>
              </div>
            </div>
          )}

          {/* Inspector Content */}
          <div className="flex-1 overflow-y-auto eng-scroll p-3 space-y-4">
            {sidebarTab === 'mechanical' && (
              <>
                {/* Selected Panel Manipulation Bar */}
                {selectedPanelIds.size > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-md p-2.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold text-blue-900">
                      <span>{selectedPanelIds.size} panel{selectedPanelIds.size > 1 ? 's' : ''} selected</span>
                      <button
                        onClick={() => setSelectedPanelIds(new Set())}
                        className="text-[10.5px] text-blue-700 hover:underline font-normal"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleRotateSelected(-15)}
                        title="Rotate -15°"
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1 bg-white border border-blue-200 rounded hover:bg-blue-100"
                      >
                        <RotateCcw className="w-3 h-3" />-15°
                      </button>
                      <button
                        onClick={() => handleRotateSelected(15)}
                        title="Rotate +15°"
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1 bg-white border border-blue-200 rounded hover:bg-blue-100"
                      >
                        <RotateCw className="w-3 h-3" />+15°
                      </button>
                      <button
                        onClick={() => handleRotateSelected(90)}
                        title="Rotate 90°"
                        className="flex-1 py-1 bg-white border border-blue-200 rounded hover:bg-blue-100"
                      >
                        90°
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={customRotateDeg}
                        onChange={(e) => setCustomRotateDeg(Number(e.target.value) || 0)}
                        className="w-16 px-1.5 py-1 bg-white border border-blue-200 rounded font-mono tabular-nums text-[11px]"
                      />
                      <button
                        onClick={() => handleSetSelectedRotation(customRotateDeg)}
                        className="px-2 py-1 bg-white border border-blue-200 rounded text-[11px] font-medium hover:bg-blue-100"
                      >
                        Set °
                      </button>
                      <button
                        onClick={handleDuplicateSelected}
                        title="Duplicate selected"
                        className="p-1 bg-white border border-blue-200 rounded hover:bg-blue-100 ml-auto"
                      >
                        <Copy className="w-3.5 h-3.5 text-blue-800" />
                      </button>
                      <button
                        onClick={handleDeleteSelected}
                        title="Delete selected"
                        className="p-1 bg-white border border-red-200 rounded hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-blue-700 flex items-center gap-1">
                      <Move className="w-3 h-3" />
                      Drag selected panel(s) on map to move. Shift+click for multi-select.
                    </p>
                  </div>
                )}

                {/* Roof Sections List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Roof Sections ({project.roofs.length})
                    </span>
                    <button
                      onClick={() => setToolMode('draw-roof')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded"
                    >
                      <Plus className="w-3 h-3" />
                      Draw Roof
                    </button>
                  </div>

                  {project.roofs.map((roof) => {
                    const area = calculatePolygonAreaM2(roof.points, project.center);
                    const count = project.panels.filter((p) => p.roofId === roof.id).length;
                    const isSelected = roof.id === activeRoofId;
                    return (
                      <div
                        key={roof.id}
                        onClick={() => {
                          setActiveRoofId(roof.id);
                          setActiveKeepoutId(null);
                        }}
                        className={`p-2 rounded-md border cursor-pointer transition-colors text-xs ${
                          isSelected
                            ? 'border-amber-500 bg-amber-50/70'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 truncate">{roof.name}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRoof(roof.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-600"
                            title="Delete roof"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {area.toFixed(0)} m² · {count} panels
                        </div>
                      </div>
                    );
                  })}

                  {/* Manual Roof Dimensions Entry */}
                  <details className="border border-slate-200 rounded-md bg-slate-50/70 px-2.5 py-2 text-xs">
                    <summary className="font-medium text-slate-700 cursor-pointer select-none">
                      Add Roof by Exact Dimensions (m)
                    </summary>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] text-slate-500">Width (m)</label>
                        <input
                          type="number"
                          min={4}
                          value={rectWidthM}
                          onChange={(e) => setRectWidthM(Math.max(4, Number(e.target.value) || 10))}
                          className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-slate-500">Length (m)</label>
                        <input
                          type="number"
                          min={4}
                          value={rectLengthM}
                          onChange={(e) => setRectLengthM(Math.max(4, Number(e.target.value) || 10))}
                          className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                    </div>
                    <button
                      onClick={handleCreateRectRoof}
                      className="mt-2 w-full py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded text-[11px] font-semibold"
                    >
                      Insert {rectWidthM}×{rectLengthM} m Roof at Center
                    </button>
                  </details>
                </div>

                {/* Active Roof Automatic Layout Rules (HelioScope Mechanical Tab style) */}
                {activeRoof && (
                  <div className="border-t border-slate-200 pt-3 space-y-2.5 text-xs">
                    <div>
                      <label className="block text-[10.5px] font-medium text-slate-600 mb-1">
                        Roof Name
                      </label>
                      <input
                        value={activeRoof.name}
                        onChange={(e) => {
                          const nextRoofs = project.roofs.map((r) =>
                            r.id === activeRoof.id ? {...r, name: e.target.value} : r
                          );
                          applyLiveChange({...project, roofs: nextRoofs});
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded"
                      />
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-medium text-slate-600 mb-1">
                        Solar Module
                      </label>
                      <select
                        value={activeRoof.rules.panelId}
                        onChange={(e) => {
                          const pid = e.target.value;
                          const nextRoof: RoofSection = {
                            ...activeRoof,
                            rules: {
                              ...activeRoof.rules,
                              panelId: pid,
                              customWattageW: undefined,
                              customWidthMm: undefined,
                              customHeightMm: undefined,
                            },
                          };
                          refillRoof(nextRoof, project, 'Changed solar module');
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-[11px]"
                      >
                        {equipment.panels.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brand} — {p.wattageW}W ({p.widthMm}×{p.heightMm})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-500">Watt (W)</label>
                        <input
                          type="number"
                          value={activeRoof.rules.customWattageW ?? activePanelSpec.wattageW}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'customWattageW',
                              parseInt(e.target.value) || activePanelSpec.wattageW
                            )
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded font-mono tabular-nums text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">W (mm)</label>
                        <input
                          type="number"
                          value={activeRoof.rules.customWidthMm ?? activePanelSpec.widthMm}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'customWidthMm',
                              parseInt(e.target.value) || activePanelSpec.widthMm
                            )
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded font-mono tabular-nums text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">H (mm)</label>
                        <input
                          type="number"
                          value={activeRoof.rules.customHeightMm ?? activePanelSpec.heightMm}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'customHeightMm',
                              parseInt(e.target.value) || activePanelSpec.heightMm
                            )
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded font-mono tabular-nums text-[11px]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-medium text-slate-600 mb-1">
                        Orientation
                      </label>
                      <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded">
                        {(['landscape', 'portrait'] as PanelOrientation[]).map((o) => (
                          <button
                            key={o}
                            onClick={() =>
                              handleUpdateRoofRule(activeRoof.id, 'orientation', o)
                            }
                            className={`py-1 rounded text-[11px] font-medium capitalize ${
                              activeRoof.rules.orientation === o
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            {o}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Azimuth (°)</label>
                        <input
                          type="number"
                          min={0}
                          max={360}
                          value={activeRoof.rules.azimuthDeg}
                          onChange={(e) =>
                            handleUpdateRoofRule(activeRoof.id, 'azimuthDeg', Number(e.target.value) || 0)
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Tilt (°)</label>
                        <input
                          type="number"
                          min={0}
                          max={45}
                          value={activeRoof.rules.tiltDeg}
                          onChange={(e) =>
                            handleUpdateRoofRule(activeRoof.id, 'tiltDeg', Number(e.target.value) || 0)
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Row Space (m)</label>
                        <input
                          type="number"
                          step="0.05"
                          min={0.05}
                          value={activeRoof.rules.rowSpacingM}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'rowSpacingM',
                              Math.max(0.05, parseFloat(e.target.value) || 0.5)
                            )
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Panel Gap (m)</label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={activeRoof.rules.moduleSpacingM}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'moduleSpacingM',
                              Math.max(0, parseFloat(e.target.value) || 0)
                            )
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Setback (m)</label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={activeRoof.rules.setbackM}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'setbackM',
                              Math.max(0, parseFloat(e.target.value) || 0)
                            )
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Alignment</label>
                        <select
                          value={activeRoof.rules.alignment}
                          onChange={(e) =>
                            handleUpdateRoofRule(
                              activeRoof.id,
                              'alignment',
                              e.target.value as AlignmentMode
                            )
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                    </div>

                    {gcrInfo && (
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                        <span>GCR: <strong className="text-slate-900">{gcrInfo.gcr.toFixed(2)}</strong></span>
                        <span>Span/Rise: <strong className="text-slate-900">{gcrInfo.spanRise.toFixed(1)}</strong></span>
                      </div>
                    )}

                    <button
                      onClick={() => refillRoof(activeRoof, project)}
                      className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-md transition-colors"
                    >
                      Auto-Fill Maximum Panels
                    </button>
                    <button
                      onClick={() => {
                        const cleared = project.panels.filter((p) => p.roofId !== activeRoof.id);
                        commitChange({...project, panels: cleared}, `Cleared panels on ${activeRoof.name}`);
                      }}
                      className="w-full py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 rounded-md text-[11px]"
                    >
                      Clear Panels on This Roof
                    </button>
                  </div>
                )}

                {/* Panel Layout Groups */}
                <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
                  <div className="font-semibold text-slate-800">Panel Layout Groups</div>
                  <div className="space-y-1">
                    {project.panelGroups.map((g) => {
                      const cnt = project.panels.filter((p) => p.groupId === g.id).length;
                      return (
                        <button
                          key={g.id}
                          onClick={() => setActiveGroupId(g.id)}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded border text-left text-[11px] ${
                            activeGroupId === g.id
                              ? 'border-blue-500 bg-blue-50 text-blue-900 font-medium'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{backgroundColor: g.color}}
                            />
                            {g.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="New group name..."
                      className="flex-1 px-2 py-1 border border-slate-200 rounded text-[11px]"
                    />
                    <button
                      onClick={handleAddGroup}
                      className="px-2.5 py-1 bg-slate-800 text-white rounded text-[11px] font-medium"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </>
            )}

            {sidebarTab === 'keepouts' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    Roof Keepouts ({project.keepouts.length})
                  </span>
                  <button
                    onClick={() => setToolMode('draw-keepout')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded text-[11px] font-semibold"
                  >
                    <Plus className="w-3 h-3" />
                    Draw Keepout
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Trace HVAC units, skylights, parapet walls, or walkways. Auto-fill keeps modules outside keepouts plus their setback.
                </p>
                {project.keepouts.length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-slate-300 rounded-md text-slate-500 text-[11px]">
                    No obstruction zones yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {project.keepouts.map((ko) => {
                      const area = calculatePolygonAreaM2(ko.points, project.center);
                      const isSel = activeKeepoutId === ko.id;
                      return (
                        <div
                          key={ko.id}
                          onClick={() => {
                            setActiveKeepoutId(ko.id);
                            setActiveRoofId(null);
                          }}
                          className={`p-2.5 border rounded-md cursor-pointer space-y-2 ${
                            isSel ? 'border-orange-500 bg-orange-50/70' : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              value={ko.name}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const next = project.keepouts.map((k) =>
                                  k.id === ko.id ? {...k, name: e.target.value} : k
                                );
                                applyLiveChange({...project, keepouts: next});
                              }}
                              className="font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-orange-400 focus:outline-none w-full"
                            />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextKo = project.keepouts.filter((k) => k.id !== ko.id);
                                commitChange({...project, keepouts: nextKo}, `Deleted keepout ${ko.name}`);
                              }}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <label className="text-[10px] text-slate-500">Setback (m)</label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={ko.setbackM}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const next = project.keepouts.map((k) =>
                                    k.id === ko.id
                                      ? {...k, setbackM: Math.max(0, parseFloat(e.target.value) || 0)}
                                      : k
                                  );
                                  applyLiveChange({...project, keepouts: next});
                                }}
                                className="w-full px-1.5 py-1 bg-white border border-slate-200 rounded font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-500">Height (m)</label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={ko.heightM}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const next = project.keepouts.map((k) =>
                                    k.id === ko.id
                                      ? {...k, heightM: Math.max(0, parseFloat(e.target.value) || 0)}
                                      : k
                                  );
                                  applyLiveChange({...project, keepouts: next});
                                }}
                                className="w-full px-1.5 py-1 bg-white border border-slate-200 rounded font-mono tabular-nums"
                              />
                            </div>
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                            Area: {area.toFixed(1)} m²
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {sidebarTab === 'electrical' && (
              <ElectricalPanel
                project={project}
                equipment={equipment}
                activePanel={activePanelSpec}
                summary={electricalSummary}
                selectedQuickInvId={selectedQuickInvId}
                onSelectQuickInvId={setSelectedQuickInvId}
                onUpdateAssignments={(assignments, note) =>
                  commitChange(
                    {...project, electrical: {...project.electrical, assignments}},
                    note ?? 'Updated electrical stringing'
                  )
                }
                onUpdateClimate={(climate) =>
                  commitChange({...project, climate}, 'Updated site temperature limits')
                }
              />
            )}

            {sidebarTab === 'simulation' && (
              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5">
                  <div className="font-semibold text-slate-900">Production Snapshot</div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-500">Annual Yield</span>
                    <span className="font-semibold">{simulation.annualEnergyKwh.toLocaleString()} kWh</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-500">Specific Yield</span>
                    <span>{simulation.specificYieldKwhKwp} kWh/kWp</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-500">Performance Ratio</span>
                    <span>{simulation.performanceRatioPct.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-500">Est. Annual Value</span>
                    <span className="font-semibold">{formatPkr(simulation.estimatedAnnualSavingsPkr)}</span>
                  </div>
                </div>
                <button
                  onClick={handleExportPdf}
                  disabled={exportingPdf}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold rounded-md"
                >
                  <FileDown className="w-4 h-4" />
                  {exportingPdf ? 'Capturing Map & PDF...' : 'Download Engineering PDF'}
                </button>
                <p className="text-[11px] text-slate-500">
                  Full monthly production chart, loss factor controls, and report notes are open on the main canvas.
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Main Workspace Canvas (Map / SLD / Simulation) */}
        <main className="flex-1 h-full overflow-hidden flex">
          {canvasView === 'map' && (
            <SatelliteMapEditor
              project={project}
              toolMode={toolMode}
              activeRoofId={activeRoofId}
              activeKeepoutId={activeKeepoutId}
              selectedPanelIds={selectedPanelIds}
              showPanels={showPanels}
              showLabels={showLabels}
              activeGroupId={activeGroupId}
              onSelectRoof={(id) => {
                setActiveRoofId(id);
                setActiveKeepoutId(null);
              }}
              onSelectKeepout={(id) => {
                setActiveKeepoutId(id);
                setActiveRoofId(null);
                setSidebarTab('keepouts');
              }}
              onFinishDrawRoof={handleFinishDrawRoof}
              onFinishDrawKeepout={handleFinishDrawKeepout}
              onUpdateRoofPoints={(roofId, points, commit) => {
                const nextRoofs = project.roofs.map((r) =>
                  r.id === roofId ? {...r, points} : r
                );
                if (commit) commitChange({...project, roofs: nextRoofs}, 'Edited roof vertices');
                else applyLiveChange({...project, roofs: nextRoofs});
              }}
              onUpdateKeepoutPoints={(koId, points, commit) => {
                const nextKo = project.keepouts.map((k) =>
                  k.id === koId ? {...k, points} : k
                );
                if (commit) commitChange({...project, keepouts: nextKo}, 'Edited keepout vertices');
                else applyLiveChange({...project, keepouts: nextKo});
              }}
              onPlaceManualPanel={handlePlaceManualPanel}
              onSelectPanels={setSelectedPanelIds}
              onMoveSelectedPanels={handleMoveSelectedPanels}
              onMoveRoof={handleMoveRoof}
              onUpdateSiteLocation={(center, label) => {
                commitChange(
                  {...project, center, locationName: label ?? project.locationName},
                  `Updated site coordinates`
                );
              }}
              onCancelDraw={() => setToolMode('select')}
              onViewStateChange={setMapViewState}
            />
          )}

          {canvasView === 'sld' && (
            <SingleLineDiagram
              projectName={project.name}
              electrical={electricalSummary}
              onBackToMap={() => setCanvasView('map')}
            />
          )}

          {canvasView === 'simulation' && (
            <SimulationView
              project={project}
              customer={customer}
              equipment={equipment}
              electrical={electricalSummary}
              simulation={simulation}
              mapOptions={mapViewState}
              onUpdateLosses={(losses) => commitChange({...project, losses}, 'Updated loss parameters')}
              onUpdateClimate={(climate) => commitChange({...project, climate}, 'Updated solar resource data')}
              onUpdateTariff={(tariffPkrPerKwh) => applyLiveChange({...project, tariffPkrPerKwh, currency: 'PKR'})}
              onUpdateNotes={(notes) => applyLiveChange({...project, notes})}
              onBackToMap={() => {
                setCanvasView('map');
                setSidebarTab('mechanical');
              }}
            />
          )}
        </main>
      </div>

      {pdfNotice && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[1100] max-w-xl w-[calc(100%-2rem)] px-4 py-2.5 rounded-md shadow-lg border text-xs font-medium flex items-center justify-between gap-3 ${
            pdfNotice.kind === 'warn'
              ? 'bg-amber-50 border-amber-400 text-amber-950'
              : 'bg-slate-900 border-slate-700 text-white'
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
    </div>
  );
};
