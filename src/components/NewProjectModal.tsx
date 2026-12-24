import React, {useState} from 'react';
import {MapPin, Search, X} from 'lucide-react';
import {BuildingType, Customer, EquipmentLibrary, LatLng, SolarProject} from '../types/solar';
import {autoFillRoofPanels, buildRectangleRoof} from '../utils/solarGeo';
import {autoConfigureQuickString} from '../utils/electricalCalc';
import {estimateClimateFromLatitude} from '../utils/solarSim';

interface NewProjectModalProps {
  customers: Customer[];
  equipment: EquipmentLibrary;
  onClose: () => void;
  onCreate: (project: SolarProject) => void;
}

interface GeoResult {
  display_name: string;
  lat: string;
  lon: string;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  customers,
  equipment,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [buildingType, setBuildingType] = useState<BuildingType>('Warehouse');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationName, setLocationName] = useState('Industrial Park Site');
  const [center, setCenter] = useState<LatLng>({lat: 24.9852, lng: 55.1492});
  const [geoResults, setGeoResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [createInitialRoof, setCreateInitialRoof] = useState(false);
  const [roofWidthM, setRoofWidthM] = useState(40);
  const [roofLengthM, setRoofLengthM] = useState(25);

  const handleGeocode = async () => {
    const q = locationQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchError('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        {headers: {'Accept-Language': 'en'}}
      );
      if (!res.ok) throw new Error('Search unavailable');
      const data = (await res.json()) as GeoResult[];
      setGeoResults(data);
      if (data.length === 0) setSearchError('No locations matched. Try a city, street, or coordinates.');
    } catch {
      setSearchError('Geocoding unavailable offline. You can enter lat/lng coordinates manually below.');
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    const defaultPanel = equipment.panels[0];
    const defaultInverter = equipment.inverters[0];
    const climate = estimateClimateFromLatitude(center.lat);

    let roofs: SolarProject['roofs'] = [];
    let panels: SolarProject['panels'] = [];
    let assignments: SolarProject['electrical']['assignments'] = [];

    if (createInitialRoof && roofWidthM > 3 && roofLengthM > 3) {
      const roof = {
        id: `roof-${Date.now()}`,
        name: 'Main Roof',
        points: buildRectangleRoof(center, roofWidthM, roofLengthM, 180),
        visible: true,
        rules: {
          panelId: defaultPanel.id,
          orientation: 'landscape' as const,
          rowSpacingM: 0.65,
          moduleSpacingM: 0.04,
          setbackM: 1.5,
          azimuthDeg: center.lat >= 0 ? 180 : 0,
          tiltDeg: 10,
          rackingType: 'Fixed Tilt Racking' as const,
          heightM: 10,
          alignment: 'center' as const,
        },
      };
      roofs = [roof];
      panels = autoFillRoofPanels(roof, [], defaultPanel, center, 'grp-default');
      if (defaultInverter && panels.length > 0) {
        assignments = autoConfigureQuickString(
          panels.length,
          defaultInverter,
          defaultPanel,
          climate,
          equipment.cables,
          1.2
        );
      }
    }

    const project: SolarProject = {
      id: `proj-${Date.now()}`,
      name: name.trim(),
      customerId,
      buildingType,
      status: 'Active',
      favorite: false,
      locationName: locationName.trim() || `${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`,
      center,
      zoom: 19,
      createdAt: now,
      updatedAt: now,
      roofs,
      keepouts: [],
      panelGroups: [{id: 'grp-default', name: 'Array Group A', color: '#2563eb'}],
      panels,
      electrical: {assignments, systemVoltagePreference: 1000},
      climate,
      losses: {
        shadingPct: 2.0,
        soilingPct: 3.0,
        lidPct: 1.0,
        mismatchPct: 1.5,
        dcWiringPct: 1.4,
        acWiringPct: 1.0,
        availabilityPct: 1.0,
        albedo: 0.25,
      },
      tariffUsdPerKwh: 0.12,
      mountingId: equipment.accessories[0]?.id ?? '',
      notes: '',
      history: [
        {
          id: `h-${Date.now()}`,
          timestamp: now,
          action: 'Project created',
          details: createInitialRoof
            ? `Created with ${roofWidthM}×${roofLengthM} m roof (${panels.length} panels).`
            : 'Created project site; ready for satellite roof tracing.',
        },
      ],
    };

    onCreate(project);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Create New Solar Project</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[78vh] overflow-y-auto eng-scroll">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Project Name *</label>
              <input
                required
                placeholder="e.g. Crescent Textile Warehouse Solar"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Customer</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="">Unassigned</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Building Type</label>
              <select
                value={buildingType}
                onChange={(e) => setBuildingType(e.target.value as BuildingType)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="Warehouse">Warehouse</option>
                <option value="Factory">Factory</option>
                <option value="Industrial Building">Industrial Building</option>
                <option value="Commercial Rooftop">Commercial Rooftop</option>
                <option value="Cold Storage">Cold Storage</option>
                <option value="Retail Plaza">Retail Plaza</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          {/* Site Location Search */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <label className="block font-semibold text-slate-800">
              Site Location Search (OpenStreetMap Nominatim — Free)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleGeocode();
                    }
                  }}
                  placeholder="Search address, industrial zone, or city..."
                  className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <button
                type="button"
                onClick={handleGeocode}
                disabled={searching}
                className="px-3.5 py-2 font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>
            {searchError && <p className="text-[11px] text-amber-700">{searchError}</p>}
            {geoResults.length > 0 && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-36 overflow-y-auto">
                {geoResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setCenter({lat: parseFloat(r.lat), lng: parseFloat(r.lon)});
                      setLocationName(r.display_name.split(',').slice(0, 3).join(','));
                      setGeoResults([]);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-amber-50 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <span className="text-slate-700 line-clamp-2">{r.display_name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-[11px] text-slate-500 mb-1">Display Label</label>
                <input
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Latitude</label>
                <input
                  type="number"
                  step="0.00001"
                  value={center.lat}
                  onChange={(e) => setCenter({...center, lat: parseFloat(e.target.value) || 0})}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Longitude</label>
                <input
                  type="number"
                  step="0.00001"
                  value={center.lng}
                  onChange={(e) => setCenter({...center, lng: parseFloat(e.target.value) || 0})}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Optional Starter Roof */}
          <div className="pt-3 border-t border-slate-100">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={createInitialRoof}
                onChange={(e) => setCreateInitialRoof(e.target.checked)}
                className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              Create starter rectangular roof polygon automatically
            </label>
            {createInitialRoof && (
              <div className="mt-2.5 grid grid-cols-2 gap-3 pl-5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Roof Width (m)</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={roofWidthM}
                    onChange={(e) => setRoofWidthM(Number(e.target.value) || 20)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Roof Length (m)</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={roofLengthM}
                    onChange={(e) => setRoofLengthM(Number(e.target.value) || 15)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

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
            Create & Open Designer
          </button>
        </div>
      </form>
    </div>
  );
};
