import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  MapPin,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  KeepoutZone,
  LatLng,
  PlacedPanel,
  RoofSection,
  SolarProject,
} from '../types/solar';
import {
  computeInsetPolygon,
  getPanelCornersLatLng,
  getPolygonEdgeLabels,
  latLngToLocal,
  localToLatLng,
} from '../utils/solarGeo';
import {MapBasemapMode} from '../utils/satelliteCapture';

export type EditorToolMode =
  | 'select'
  | 'draw-roof'
  | 'draw-keepout'
  | 'place-panel'
  | 'move-roof';

interface SatelliteMapEditorProps {
  project: SolarProject;
  toolMode: EditorToolMode;
  activeRoofId: string | null;
  activeKeepoutId: string | null;
  selectedPanelIds: Set<string>;
  showPanels: boolean;
  showLabels: boolean;
  activeGroupId: string;
  onSelectRoof: (roofId: string) => void;
  onSelectKeepout: (keepoutId: string) => void;
  onFinishDrawRoof: (points: LatLng[]) => void;
  onFinishDrawKeepout: (points: LatLng[]) => void;
  onUpdateRoofPoints: (roofId: string, points: LatLng[], commit: boolean) => void;
  onUpdateKeepoutPoints: (keepoutId: string, points: LatLng[], commit: boolean) => void;
  onPlaceManualPanel: (latLng: LatLng) => void;
  onSelectPanels: (ids: Set<string>) => void;
  onMoveSelectedPanels: (deltaLocal: {x: number; y: number}, commit: boolean) => void;
  onMoveRoof: (roofId: string, deltaLocal: {x: number; y: number}, commit: boolean) => void;
  onUpdateSiteLocation: (center: LatLng, label?: string) => void;
  onCancelDraw: () => void;
  onViewStateChange?: (state: {center: LatLng; zoom: number; basemap: MapBasemapMode}) => void;
}

type BasemapMode = MapBasemapMode;

export const SatelliteMapEditor: React.FC<SatelliteMapEditorProps> = ({
  project,
  toolMode,
  activeRoofId,
  activeKeepoutId,
  selectedPanelIds,
  showPanels,
  showLabels,
  onSelectRoof,
  onSelectKeepout,
  onFinishDrawRoof,
  onFinishDrawKeepout,
  onUpdateRoofPoints,
  onUpdateKeepoutPoints,
  onPlaceManualPanel,
  onSelectPanels,
  onMoveSelectedPanels,
  onMoveRoof,
  onUpdateSiteLocation,
  onCancelDraw,
  onViewStateChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const roofGroupRef = useRef<L.LayerGroup | null>(null);
  const keepoutGroupRef = useRef<L.LayerGroup | null>(null);
  const panelGroupRef = useRef<L.LayerGroup | null>(null);
  const handleGroupRef = useRef<L.LayerGroup | null>(null);
  const drawGroupRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<BasemapMode>('satellite');
  const basemapRef = useRef<BasemapMode>('satellite');
  basemapRef.current = basemap;
  const [drawPoints, setDrawPoints] = useState<LatLng[]>([]);
  const [cursorLatLng, setCursorLatLng] = useState<LatLng | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{display_name: string; lat: string; lon: string}[]>([]);
  const [searching, setSearching] = useState(false);

  // Refs for latest props inside Leaflet event handlers
  const stateRef = useRef({
    project,
    toolMode,
    activeRoofId,
    activeKeepoutId,
    selectedPanelIds,
    drawPoints,
    onSelectRoof,
    onSelectKeepout,
    onFinishDrawRoof,
    onFinishDrawKeepout,
    onUpdateRoofPoints,
    onUpdateKeepoutPoints,
    onPlaceManualPanel,
    onSelectPanels,
    onMoveSelectedPanels,
    onMoveRoof,
    onViewStateChange,
  });

  stateRef.current = {
    project,
    toolMode,
    activeRoofId,
    activeKeepoutId,
    selectedPanelIds,
    drawPoints,
    onSelectRoof,
    onSelectKeepout,
    onFinishDrawRoof,
    onFinishDrawKeepout,
    onUpdateRoofPoints,
    onUpdateKeepoutPoints,
    onPlaceManualPanel,
    onSelectPanels,
    onMoveSelectedPanels,
    onMoveRoof,
    onViewStateChange,
  };

  // Clear drawing draft whenever tool mode changes
  useEffect(() => {
    setDrawPoints([]);
  }, [toolMode]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [project.center.lat, project.center.lng],
      zoom: project.zoom || 19,
      maxZoom: 22,
      minZoom: 3,
      zoomControl: false,
      doubleClickZoom: false,
    });

    L.control.scale({imperial: false, metric: true, position: 'bottomright'}).addTo(map);

    baseLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 22,
        maxNativeZoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      }
    ).addTo(map);

    roofGroupRef.current = L.layerGroup().addTo(map);
    keepoutGroupRef.current = L.layerGroup().addTo(map);
    panelGroupRef.current = L.layerGroup().addTo(map);
    handleGroupRef.current = L.layerGroup().addTo(map);
    drawGroupRef.current = L.layerGroup().addTo(map);

    // Drag tracking for moving selected panels or whole roofs
    let draggingType: 'panels' | 'roof' | null = null;
    let dragStartLocal = {x: 0, y: 0};
    let lastDelta = {x: 0, y: 0};

    map.on('click', (e: L.LeafletMouseEvent) => {
      const s = stateRef.current;
      const pt = {lat: e.latlng.lat, lng: e.latlng.lng};

      if (s.toolMode === 'draw-roof' || s.toolMode === 'draw-keepout') {
        setDrawPoints((prev) => [...prev, pt]);
        return;
      }

      if (s.toolMode === 'place-panel') {
        s.onPlaceManualPanel(pt);
        return;
      }

      // Clicking empty canvas clears panel selection
      if (s.toolMode === 'select' && !e.originalEvent.shiftKey) {
        s.onSelectPanels(new Set());
      }
    });

    map.on('dblclick', () => {
      const s = stateRef.current;
      if (s.toolMode === 'draw-roof' && s.drawPoints.length >= 3) {
        const pts = [...s.drawPoints];
        setDrawPoints([]);
        s.onFinishDrawRoof(pts);
      } else if (s.toolMode === 'draw-keepout' && s.drawPoints.length >= 3) {
        const pts = [...s.drawPoints];
        setDrawPoints([]);
        s.onFinishDrawKeepout(pts);
      }
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorLatLng({lat: e.latlng.lat, lng: e.latlng.lng});
      if (draggingType === 'panels') {
        const s = stateRef.current;
        const cur = latLngToLocal({lat: e.latlng.lat, lng: e.latlng.lng}, s.project.center);
        const dx = cur.x - dragStartLocal.x;
        const dy = cur.y - dragStartLocal.y;
        const step = {x: dx - lastDelta.x, y: dy - lastDelta.y};
        lastDelta = {x: dx, y: dy};
        if (Math.abs(step.x) > 0.005 || Math.abs(step.y) > 0.005) {
          s.onMoveSelectedPanels(step, false);
        }
      } else if (draggingType === 'roof' && stateRef.current.activeRoofId) {
        const s = stateRef.current;
        const cur = latLngToLocal({lat: e.latlng.lat, lng: e.latlng.lng}, s.project.center);
        const dx = cur.x - dragStartLocal.x;
        const dy = cur.y - dragStartLocal.y;
        const step = {x: dx - lastDelta.x, y: dy - lastDelta.y};
        lastDelta = {x: dx, y: dy};
        if (Math.abs(step.x) > 0.005 || Math.abs(step.y) > 0.005) {
          s.onMoveRoof(s.activeRoofId!, step, false);
        }
      }
    });

    const stopDragging = () => {
      if (draggingType === 'panels') {
        draggingType = null;
        map.dragging.enable();
        stateRef.current.onMoveSelectedPanels({x: 0, y: 0}, true);
      } else if (draggingType === 'roof' && stateRef.current.activeRoofId) {
        draggingType = null;
        map.dragging.enable();
        stateRef.current.onMoveRoof(stateRef.current.activeRoofId!, {x: 0, y: 0}, true);
      }
    };

    map.on('mouseup', stopDragging);
    map.getContainer().addEventListener('msd-start-panel-drag', ((ev: CustomEvent) => {
      const s = stateRef.current;
      draggingType = 'panels';
      dragStartLocal = latLngToLocal(ev.detail.latLng, s.project.center);
      lastDelta = {x: 0, y: 0};
      map.dragging.disable();
    }) as EventListener);

    map.getContainer().addEventListener('msd-start-roof-drag', ((ev: CustomEvent) => {
      const s = stateRef.current;
      draggingType = 'roof';
      dragStartLocal = latLngToLocal(ev.detail.latLng, s.project.center);
      lastDelta = {x: 0, y: 0};
      map.dragging.disable();
    }) as EventListener);

    const emitView = () => {
      const c = map.getCenter();
      stateRef.current.onViewStateChange?.({
        center: {lat: c.lat, lng: c.lng},
        zoom: map.getZoom(),
        basemap: basemapRef.current,
      });
    };
    map.on('moveend', emitView);
    map.on('zoomend', emitView);

    mapRef.current = map;
    emitView();

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center when switching to a different project ID
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([project.center.lat, project.center.lng], project.zoom || 19, {animate: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Swap basemap tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }

    if (basemap === 'street') {
      baseLayerRef.current = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 22,
          maxNativeZoom: 19,
          attribution: '© OpenStreetMap contributors',
        }
      ).addTo(map);
    } else {
      baseLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 22,
          maxNativeZoom: 19,
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
        }
      ).addTo(map);
      if (basemap === 'hybrid') {
        labelLayerRef.current = L.tileLayer(
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          {maxZoom: 22, maxNativeZoom: 19, opacity: 0.9}
        ).addTo(map);
      }
    }
    baseLayerRef.current.bringToBack();
    const c = map.getCenter();
    stateRef.current.onViewStateChange?.({
      center: {lat: c.lat, lng: c.lng},
      zoom: map.getZoom(),
      basemap,
    });
  }, [basemap]);

  // Update cursor style based on active CAD tool
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (toolMode === 'draw-roof' || toolMode === 'draw-keepout' || toolMode === 'place-panel') {
      el.style.cursor = 'crosshair';
    } else if (toolMode === 'move-roof') {
      el.style.cursor = 'grab';
    } else {
      el.style.cursor = '';
    }
  }, [toolMode]);

  // Render roof polygons, setback boundaries & edge dimension labels
  useEffect(() => {
    const group = roofGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    project.roofs.forEach((roof: RoofSection) => {
      if (!roof.visible || roof.points.length < 3) return;
      const isActive = roof.id === activeRoofId;
      const latlngs = roof.points.map((p) => [p.lat, p.lng] as [number, number]);

      const poly = L.polygon(latlngs, {
        color: isActive ? '#f59e0b' : '#eab308',
        weight: isActive ? 3 : 2,
        fillColor: '#facc15',
        fillOpacity: isActive ? 0.16 : 0.08,
      }).addTo(group);

      poly.on('click', (e: L.LeafletMouseEvent) => {
        if (stateRef.current.toolMode === 'draw-roof' || stateRef.current.toolMode === 'draw-keepout' || stateRef.current.toolMode === 'place-panel') {
          return;
        }
        L.DomEvent.stopPropagation(e);
        stateRef.current.onSelectRoof(roof.id);
      });

      poly.on('mousedown', (e: L.LeafletMouseEvent) => {
        if (stateRef.current.toolMode === 'move-roof') {
          L.DomEvent.stopPropagation(e);
          stateRef.current.onSelectRoof(roof.id);
          map.getContainer().dispatchEvent(
            new CustomEvent('msd-start-roof-drag', {
              detail: {latLng: {lat: e.latlng.lat, lng: e.latlng.lng}},
            })
          );
        }
      });

      // Setback dashed inner boundary
      if (roof.rules.setbackM > 0) {
        const inset = computeInsetPolygon(roof.points, roof.rules.setbackM, project.center);
        if (inset.length >= 3) {
          L.polygon(
            inset.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: '#fef08a',
              weight: 1.2,
              dashArray: '5, 5',
              fill: false,
              interactive: false,
            }
          ).addTo(group);
        }
      }

      // Edge dimension labels (meters)
      if (showLabels) {
        const edges = getPolygonEdgeLabels(roof.points, project.center);
        edges.forEach((edge) => {
          if (edge.lengthM < 1.5) return;
          L.marker([edge.midpoint.lat, edge.midpoint.lng], {
            interactive: false,
            icon: L.divIcon({
              className: '',
              html: `<div class="roof-edge-label">${edge.lengthM.toFixed(1)} m</div>`,
              iconSize: [0, 0],
            }),
          }).addTo(group);
        });
      }
    });
  }, [project.roofs, project.center, activeRoofId, showLabels]);

  // Render keepout obstruction zones
  useEffect(() => {
    const group = keepoutGroupRef.current;
    if (!group) return;
    group.clearLayers();

    project.keepouts.forEach((ko: KeepoutZone) => {
      if (ko.points.length < 3) return;
      const isActive = ko.id === activeKeepoutId;
      const poly = L.polygon(
        ko.points.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: isActive ? '#ffffff' : '#ea580c',
          weight: isActive ? 2.5 : 1.8,
          fillColor: '#f97316',
          fillOpacity: 0.45,
        }
      ).addTo(group);

      poly.on('click', (e: L.LeafletMouseEvent) => {
        if (stateRef.current.toolMode === 'draw-roof' || stateRef.current.toolMode === 'draw-keepout' || stateRef.current.toolMode === 'place-panel') {
          return;
        }
        L.DomEvent.stopPropagation(e);
        stateRef.current.onSelectKeepout(ko.id);
      });

      if (showLabels) {
        const avgLat = ko.points.reduce((s, p) => s + p.lat, 0) / ko.points.length;
        const avgLng = ko.points.reduce((s, p) => s + p.lng, 0) / ko.points.length;
        L.marker([avgLat, avgLng], {
          interactive: false,
          icon: L.divIcon({
            className: '',
            html: `<div class="keepout-label">${ko.name}</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);
      }
    });
  }, [project.keepouts, activeKeepoutId, showLabels]);

  // Render placed solar panels
  useEffect(() => {
    const group = panelGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    if (!showPanels) return;

    const grpColorMap = new Map(project.panelGroups.map((g) => [g.id, g.color]));

    project.panels.forEach((panel: PlacedPanel) => {
      const corners = getPanelCornersLatLng(panel, project.center);
      const isSelected = selectedPanelIds.has(panel.id);
      const grpColor = grpColorMap.get(panel.groupId) ?? '#2563eb';

      const poly = L.polygon(
        corners.map((c) => [c.lat, c.lng] as [number, number]),
        {
          color: isSelected ? '#f59e0b' : '#bfdbfe',
          weight: isSelected ? 2 : 0.7,
          fillColor: isSelected ? '#0284c7' : grpColor,
          fillOpacity: isSelected ? 0.92 : 0.84,
        }
      ).addTo(group);

      poly.on('click', (e: L.LeafletMouseEvent) => {
        if (stateRef.current.toolMode !== 'select') return;
        L.DomEvent.stopPropagation(e);
        const cur = new Set(stateRef.current.selectedPanelIds);
        if (e.originalEvent.shiftKey || e.originalEvent.ctrlKey || e.originalEvent.metaKey) {
          if (cur.has(panel.id)) cur.delete(panel.id);
          else cur.add(panel.id);
        } else {
          cur.clear();
          cur.add(panel.id);
        }
        stateRef.current.onSelectPanels(cur);
      });

      poly.on('mousedown', (e: L.LeafletMouseEvent) => {
        if (stateRef.current.toolMode !== 'select') return;
        if (!stateRef.current.selectedPanelIds.has(panel.id)) {
          if (!e.originalEvent.shiftKey) {
            stateRef.current.onSelectPanels(new Set([panel.id]));
          } else {
            return;
          }
        }
        L.DomEvent.stopPropagation(e);
        map.getContainer().dispatchEvent(
          new CustomEvent('msd-start-panel-drag', {
            detail: {latLng: {lat: e.latlng.lat, lng: e.latlng.lng}},
          })
        );
      });
    });
  }, [project.panels, project.panelGroups, project.center, selectedPanelIds, showPanels]);

  // Render draggable polygon vertex handles for active roof or keepout
  useEffect(() => {
    const group = handleGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (toolMode !== 'select') return;

    const activeRoof = project.roofs.find((r) => r.id === activeRoofId);
    if (activeRoof) {
      activeRoof.points.forEach((pt, idx) => {
        const marker = L.marker([pt.lat, pt.lng], {
          draggable: true,
          icon: L.divIcon({
            className: 'vertex-handle',
            iconSize: [11, 11],
            iconAnchor: [5.5, 5.5],
          }),
        }).addTo(group);

        marker.on('drag', (e) => {
          const ll = (e.target as L.Marker).getLatLng();
          const next = [...activeRoof.points];
          next[idx] = {lat: ll.lat, lng: ll.lng};
          stateRef.current.onUpdateRoofPoints(activeRoof.id, next, false);
        });
        marker.on('dragend', (e) => {
          const ll = (e.target as L.Marker).getLatLng();
          const next = [...activeRoof.points];
          next[idx] = {lat: ll.lat, lng: ll.lng};
          stateRef.current.onUpdateRoofPoints(activeRoof.id, next, true);
        });
      });
    }

    const activeKo = project.keepouts.find((k) => k.id === activeKeepoutId);
    if (activeKo) {
      activeKo.points.forEach((pt, idx) => {
        const marker = L.marker([pt.lat, pt.lng], {
          draggable: true,
          icon: L.divIcon({
            className: 'vertex-handle-keepout',
            iconSize: [10, 10],
            iconAnchor: [5, 5],
          }),
        }).addTo(group);

        marker.on('dragend', (e) => {
          const ll = (e.target as L.Marker).getLatLng();
          const next = [...activeKo.points];
          next[idx] = {lat: ll.lat, lng: ll.lng};
          stateRef.current.onUpdateKeepoutPoints(activeKo.id, next, true);
        });
      });
    }
  }, [project.roofs, project.keepouts, activeRoofId, activeKeepoutId, toolMode]);

  // Render active polygon drawing preview
  useEffect(() => {
    const group = drawGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (drawPoints.length === 0) return;

    const isKeepout = toolMode === 'draw-keepout';
    const previewPts = cursorLatLng ? [...drawPoints, cursorLatLng] : drawPoints;

    if (previewPts.length >= 2) {
      L.polyline(
        previewPts.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: isKeepout ? '#f97316' : '#f59e0b',
          weight: 2.5,
          dashArray: '6, 5',
        }
      ).addTo(group);
    }

    if (previewPts.length >= 3) {
      L.polygon(
        previewPts.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: isKeepout ? '#f97316' : '#f59e0b',
          weight: 0,
          fillColor: isKeepout ? '#fb923c' : '#fde047',
          fillOpacity: 0.22,
          interactive: false,
        }
      ).addTo(group);
    }

    drawPoints.forEach((pt, idx) => {
      const m = L.circleMarker([pt.lat, pt.lng], {
        radius: idx === 0 ? 7 : 5,
        color: '#ffffff',
        weight: 2,
        fillColor: isKeepout ? '#ea580c' : '#d97706',
        fillOpacity: 1,
      }).addTo(group);

      if (idx === 0 && drawPoints.length >= 3) {
        m.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          const pts = [...drawPoints];
          setDrawPoints([]);
          if (toolMode === 'draw-roof') onFinishDrawRoof(pts);
          else if (toolMode === 'draw-keepout') onFinishDrawKeepout(pts);
        });
      }
    });
  }, [drawPoints, cursorLatLng, toolMode, onFinishDrawRoof, onFinishDrawKeepout]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (project.roofs.length > 0 && project.roofs[0].points.length >= 3) {
      const allPts = project.roofs.flatMap((r) => r.points.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(L.latLngBounds(allPts), {padding: [60, 60], maxZoom: 20});
    } else {
      map.setView([project.center.lat, project.center.lng], 19, {animate: true});
    }
  };

  const handleSearchLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`
      );
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data);
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="relative flex-1 h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Floating Location Search (top-left of map) */}
      <div className="absolute top-3 left-3 z-[400] w-72 max-w-[calc(100%-160px)]">
        <form onSubmit={handleSearchLocation} className="flex shadow-md rounded-md overflow-hidden border border-slate-700/40 bg-white">
          <Search className="w-3.5 h-3.5 text-slate-400 self-center ml-2.5 shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Jump to site address..."
            className="flex-1 px-2 py-1.5 text-xs focus:outline-none text-slate-800 bg-white"
          />
          <button
            type="submit"
            disabled={searching}
            className="px-2.5 py-1.5 text-[11px] font-semibold bg-slate-800 text-white hover:bg-slate-700 whitespace-nowrap"
          >
            {searching ? '...' : 'Go'}
          </button>
        </form>
        {searchResults.length > 0 && (
          <div className="mt-1 bg-white border border-slate-200 rounded-md shadow-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
            {searchResults.map((r, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  const pt = {lat: parseFloat(r.lat), lng: parseFloat(r.lon)};
                  mapRef.current?.setView([pt.lat, pt.lng], 19, {animate: true});
                  onUpdateSiteLocation(pt, r.display_name.split(',').slice(0, 3).join(','));
                  setSearchResults([]);
                  setSearchQuery('');
                }}
                className="w-full text-left px-2.5 py-2 text-[11px] hover:bg-amber-50 flex items-start gap-1.5 text-slate-700"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span className="line-clamp-2">{r.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Floating Drawing Mode Helper Banner */}
      {(toolMode === 'draw-roof' || toolMode === 'draw-keepout' || toolMode === 'place-panel' || toolMode === 'move-roof') && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[400] bg-slate-900/95 text-white px-4 py-2 rounded-md shadow-lg flex items-center gap-3 text-xs border border-slate-700">
          <span>
            {toolMode === 'draw-roof' &&
              `Click roof corners (${drawPoints.length} points). Double-click or click first point to close.`}
            {toolMode === 'draw-keepout' &&
              `Click obstruction corners (${drawPoints.length} points). Double-click or click first point to close.`}
            {toolMode === 'place-panel' && 'Click anywhere on the map to place a solar module.'}
            {toolMode === 'move-roof' && 'Drag any roof polygon to reposition it.'}
          </span>
          {(toolMode === 'draw-roof' || toolMode === 'draw-keepout') && drawPoints.length >= 3 && (
            <button
              onClick={() => {
                const pts = [...drawPoints];
                setDrawPoints([]);
                if (toolMode === 'draw-roof') onFinishDrawRoof(pts);
                else onFinishDrawKeepout(pts);
              }}
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 rounded font-semibold whitespace-nowrap"
            >
              Finish Shape
            </button>
          )}
          <button
            onClick={() => {
              setDrawPoints([]);
              onCancelDraw();
            }}
            className="px-2 py-1 bg-slate-700 hover:bg-slate-600 rounded whitespace-nowrap"
          >
            Done
          </button>
        </div>
      )}

      {/* Floating Top-Right Map Controls */}
      <div className="absolute top-3 right-3 z-[400] flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleRecenter}
            title="Recenter View on Roof"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded shadow-sm text-[11px] font-semibold whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-600" />
            Recenter
          </button>
          <div className="flex bg-white border border-slate-300 rounded shadow-sm overflow-hidden text-[11px] font-medium">
            {(['satellite', 'hybrid', 'street'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setBasemap(m)}
                className={`px-2 py-1.5 capitalize transition-colors ${
                  basemap === m ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Zoom Buttons */}
        <div className="flex flex-col bg-white border border-slate-300 rounded shadow-sm overflow-hidden">
          <button
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom in"
            className="p-1.5 hover:bg-slate-100 text-slate-700 border-b border-slate-200"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom out"
            className="p-1.5 hover:bg-slate-100 text-slate-700"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Coordinates Display */}
      {cursorLatLng && (
        <div className="absolute bottom-2 left-3 z-[400] bg-slate-900/80 text-slate-100 px-2 py-1 rounded text-[10px] font-mono tabular-nums flex items-center gap-1.5 pointer-events-none">
          <Layers className="w-3 h-3 text-amber-400" />
          {cursorLatLng.lat.toFixed(6)}, {cursorLatLng.lng.toFixed(6)}
        </div>
      )}
    </div>
  );
};
