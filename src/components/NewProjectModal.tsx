import React, {useEffect, useRef, useState} from 'react';
import {ExternalLink, Link2, Loader2, MapPin, Search, X} from 'lucide-react';
import {BuildingType, Customer, EquipmentLibrary, LatLng, SolarProject} from '../types/solar';
import {autoFillRoofPanels, buildRectangleRoof} from '../utils/solarGeo';
import {autoConfigureQuickString} from '../utils/electricalCalc';
import {estimateClimateFromLatitude} from '../utils/solarSim';
import {
  convertUsdRateToPkr,
  DEFAULT_CURRENCY,
  getStoredUsdToPkrRate,
} from '../utils/currency';
import {
  GeocodingSuggestion,
  parseDirectCoordinates,
  parseMapUrl,
  resolveShortMapUrl,
  searchLocations,
} from '../utils/geocoding';

interface NewProjectModalProps {
  customers: Customer[];
  equipment: EquipmentLibrary;
  usdToPkrRate?: number;
  onClose: () => void;
  onCreate: (project: SolarProject) => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  customers,
  equipment,
  usdToPkrRate,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [buildingType, setBuildingType] = useState<BuildingType>('Warehouse');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationName, setLocationName] = useState('');
  const [center, setCenter] = useState<LatLng>({lat: 24.8607, lng: 67.0011});
  const [geoResults, setGeoResults] = useState<GeocodingSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchNotice, setSearchNotice] = useState('');
  const [recommendedZoom, setRecommendedZoom] = useState(19);
  const [createInitialRoof, setCreateInitialRoof] = useState(false);
  const [roofWidthM, setRoofWidthM] = useState(40);
  const [roofLengthM, setRoofLengthM] = useState(25);
  const [showUrlBox, setShowUrlBox] = useState(false);
  const [mapUrlInput, setMapUrlInput] = useState('');
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [urlStatus, setUrlStatus] = useState<{kind: 'ok' | 'warn'; text: string; openUrl?: string} | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextAutoRef = useRef(false);

  useEffect(() => {
    if (skipNextAutoRef.current) {
      skipNextAutoRef.current = false;
      return;
    }
    const q = locationQuery.trim();
    if (!q) {
      abortRef.current?.abort();
      setGeoResults([]);
      setSearchError('');
      setSearchNotice('');
      setSearching(false);
      return;
    }
    const directCoords = parseDirectCoordinates(q);
    const parsedLink = parseMapUrl(q);

    // Immediately auto-apply exact coordinates pasted into the Search box
    if (directCoords) {
      setCenter(directCoords);
      setLocationName(`${directCoords.lat.toFixed(5)}, ${directCoords.lng.toFixed(5)}`);
      setRecommendedZoom(19);
      setGeoResults([]);
      setSearchError('');
      setSearchNotice('');
      setUrlStatus({
        kind: 'ok',
        text: `Exact coordinates loaded: ${directCoords.lat.toFixed(6)}, ${directCoords.lng.toFixed(6)}. Ready to create project.`,
      });
      setShowUrlBox(true);
      setMapUrlInput(q);
      setSearching(false);
      return;
    }

    // Immediately handle any pasted map URL (full or short)
    if (parsedLink) {
      setShowUrlBox(true);
      setMapUrlInput(q);
      setGeoResults([]);
      setSearching(false);
      if (parsedLink.isShortUrl) {
        setSearchError('');
        setSearchNotice('');
        resolveShortAndApply(q, parsedLink.safeOpenUrl);
        return;
      }
      if (parsedLink.coords) {
        setCenter(parsedLink.coords);
        setRecommendedZoom(parsedLink.recommendedZoom);
        setLocationName(
          parsedLink.label ||
            `${parsedLink.coords.lat.toFixed(5)}, ${parsedLink.coords.lng.toFixed(5)}`
        );
        setSearchError('');
        setSearchNotice('');
        const coordText = `${parsedLink.coords.lat.toFixed(6)}, ${parsedLink.coords.lng.toFixed(6)}`;
        setUrlStatus({
          kind: 'ok',
          text: parsedLink.isExactPin
            ? `Exact pin loaded${parsedLink.label ? `: ${parsedLink.label}` : ''} (${coordText}). Ready to create project.`
            : `Map center loaded${parsedLink.label ? `: ${parsedLink.label}` : ''} (${coordText}) — verify the pin on the exact roof after opening.`,
        });
        return;
      }
      if (parsedLink.queryText) {
        setUrlStatus({
          kind: 'ok',
          text: `Searching place from link: "${parsedLink.queryText}"`,
        });
        // Fall through to geocode parsedLink.queryText
      } else {
        setSearchError('');
        setSearchNotice('');
        setUrlStatus({
          kind: 'warn',
          text: 'No coordinates found in this map link. Please copy the FULL Google Maps URL containing @lat,lng or paste exact lat, lng coordinates.',
          openUrl: parsedLink.safeOpenUrl,
        });
        return;
      }
    }

    if (!parsedLink?.queryText && q.length < 3) {
      setGeoResults([]);
      setSearchNotice('');
      return;
    }
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setSearching(true);
      setSearchError('');
      try {
        const res = await searchLocations(parsedLink?.queryText || q, {
          mode: 'autocomplete',
          biasCenter: center,
          limit: 6,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        setGeoResults(res.results);
        setSearchNotice(res.notice ?? '');
        setSearchError(res.results.length === 0 ? res.error ?? '' : '');
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 380);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationQuery]);

  const applyParsedMapUrlResult = (parsed: NonNullable<ReturnType<typeof parseMapUrl>>, resolvedSource?: string) => {
    if (parsed.coords) {
      setCenter(parsed.coords);
      setRecommendedZoom(parsed.recommendedZoom);
      const nextLabel =
        parsed.label || `${parsed.coords.lat.toFixed(5)}, ${parsed.coords.lng.toFixed(5)}`;
      setLocationName(nextLabel);
      if (resolvedSource) {
        setMapUrlInput(resolvedSource);
      }
      setSearchError('');
      setSearchNotice('');
      setGeoResults([]);
      const coordText = `${parsed.coords.lat.toFixed(6)}, ${parsed.coords.lng.toFixed(6)}`;
      setUrlStatus({
        kind: 'ok',
        text: parsed.isExactPin
          ? `Exact pin loaded${parsed.label ? `: ${parsed.label}` : ''} (${coordText}). Ready to create project.`
          : `Map center loaded${parsed.label ? `: ${parsed.label}` : ''} (${coordText}) — verify the pin on the exact roof after opening.`,
      });
      return true;
    }
    return false;
  };

  const resolveShortAndApply = async (
    shortUrl: string,
    safeOpenUrl?: string
  ): Promise<{ok: boolean; coords?: LatLng; label?: string | null; zoom?: number}> => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setResolvingUrl(true);
    setUrlStatus({
      kind: 'ok',
      text: 'Resolving short Google Maps link...',
    });
    try {
      const resolved = await resolveShortMapUrl(shortUrl, ctrl.signal);
      if (ctrl.signal.aborted) return {ok: false};
      if (resolved.ok) {
        if (resolved.resolvedUrl) {
          const parsedResolved = parseMapUrl(resolved.resolvedUrl);
          if (parsedResolved?.coords) {
            applyParsedMapUrlResult(parsedResolved, resolved.resolvedUrl);
            return {
              ok: true,
              coords: parsedResolved.coords,
              label: parsedResolved.label ?? resolved.label,
              zoom: parsedResolved.recommendedZoom,
            };
          }
          if (parsedResolved?.queryText) {
            setLocationQuery(parsedResolved.queryText);
            setUrlStatus({
              kind: 'ok',
              text: `Resolved link place: "${parsedResolved.queryText}" — searching map...`,
            });
            return {ok: false};
          }
        }
        if (resolved.coords) {
          const label =
            resolved.label ||
            `${resolved.coords.lat.toFixed(5)}, ${resolved.coords.lng.toFixed(5)}`;
          setCenter(resolved.coords);
          setRecommendedZoom(19);
          setLocationName(label);
          setMapUrlInput(`${resolved.coords.lat.toFixed(6)}, ${resolved.coords.lng.toFixed(6)}`);
          setSearchError('');
          setSearchNotice('');
          setGeoResults([]);
          setUrlStatus({
            kind: 'ok',
            text: `Exact pin loaded${resolved.label ? `: ${resolved.label}` : ''} (${resolved.coords.lat.toFixed(6)}, ${resolved.coords.lng.toFixed(6)}). Ready to create project.`,
          });
          return {
            ok: true,
            coords: resolved.coords,
            label: resolved.label ?? null,
            zoom: 19,
          };
        }
      }
      setUrlStatus({
        kind: 'warn',
        text:
          resolved.error ||
          'Could not expand this short link automatically. Click "Open in Google Maps" below, copy the full address-bar URL (with @lat,lng or !3d...!4d...), and paste it here. Project creation is paused so it will not open Dubai.',
        openUrl: safeOpenUrl,
      });
      return {ok: false};
    } finally {
      if (!ctrl.signal.aborted) setResolvingUrl(false);
    }
  };

  const applyMapUrl = async (rawInput?: string) => {
    const raw = (rawInput ?? mapUrlInput).trim();
    if (!raw) return;

    const direct = parseDirectCoordinates(raw);
    if (direct) {
      setCenter(direct);
      setRecommendedZoom(19);
      setLocationName(`${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`);
      setSearchError('');
      setSearchNotice('');
      setUrlStatus({
        kind: 'ok',
        text: `Exact coordinates applied: ${direct.lat.toFixed(6)}, ${direct.lng.toFixed(6)}`,
      });
      return;
    }

    const parsed = parseMapUrl(raw);
    if (!parsed) {
      setUrlStatus({
        kind: 'warn',
        text: 'Please paste a valid Google Maps, OpenStreetMap, Apple Maps, Bing Maps, Waze, geo: link, or lat, lng coordinates.',
      });
      return;
    }

    if (parsed.isShortUrl) {
      await resolveShortAndApply(raw, parsed.safeOpenUrl);
      return;
    }

    if (applyParsedMapUrlResult(parsed, raw)) {
      return;
    }

    if (parsed.queryText) {
      setLocationQuery(parsed.queryText);
      setUrlStatus({
        kind: 'ok',
        text: `Searching place from URL: "${parsed.queryText}"`,
      });
      return;
    }

    setUrlStatus({
      kind: 'warn',
      text: 'No coordinates found in this link. Copy the full Google Maps URL containing @lat,lng or paste exact lat, lng coordinates.',
      openUrl: parsed.safeOpenUrl,
    });
  };

  const handleGeocode = async () => {
    const q = locationQuery.trim();
    if (!q) return;
    const maybeUrl = parseMapUrl(q);
    if (maybeUrl) {
      setShowUrlBox(true);
      setMapUrlInput(q);
      await applyMapUrl(q);
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSearching(true);
    setSearchError('');
    try {
      const res = await searchLocations(q, {
        mode: 'submit',
        biasCenter: center,
        limit: 7,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setGeoResults(res.results);
      setSearchNotice(res.notice ?? '');
      setSearchError(res.results.length === 0 ? res.error ?? '' : '');
    } finally {
      if (!ctrl.signal.aborted) setSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || resolvingUrl) return;

    // Resolve any pending URL or coordinates BEFORE creating project
    let effectiveCenter = center;
    let effectiveLocationName = locationName;
    let effectiveZoom = recommendedZoom;

    const rawUrlCandidate = mapUrlInput.trim() || locationQuery.trim();
    if (rawUrlCandidate) {
      const direct = parseDirectCoordinates(rawUrlCandidate);
      if (direct) {
        effectiveCenter = direct;
        effectiveZoom = 19;
        if (!effectiveLocationName.trim()) {
          effectiveLocationName = `${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`;
        }
      } else {
        const parsed = parseMapUrl(rawUrlCandidate);
        if (parsed) {
          if (parsed.isShortUrl) {
            setShowUrlBox(true);
            const resolved = await resolveShortAndApply(rawUrlCandidate, parsed.safeOpenUrl);
            if (!resolved.ok || !resolved.coords) {
              return;
            }
            effectiveCenter = resolved.coords;
            effectiveZoom = resolved.zoom ?? 19;
            effectiveLocationName =
              resolved.label ||
              `${resolved.coords.lat.toFixed(5)}, ${resolved.coords.lng.toFixed(5)}`;
          } else if (parsed.coords) {
            effectiveCenter = parsed.coords;
            effectiveZoom = parsed.recommendedZoom;
            effectiveLocationName =
              parsed.label || `${parsed.coords.lat.toFixed(5)}, ${parsed.coords.lng.toFixed(5)}`;
          } else {
            setShowUrlBox(true);
            setUrlStatus({
              kind: 'warn',
              text: 'Cannot create project yet: no coordinates found in this link. Paste the FULL Google Maps URL (with @lat,lng or !3d...!4d...) or exact lat, lng coordinates so the project opens at the exact roof.',
              openUrl: parsed.safeOpenUrl,
            });
            return;
          }
        } else if (/https?:\/\//i.test(rawUrlCandidate)) {
          setShowUrlBox(true);
          setUrlStatus({
            kind: 'warn',
            text: 'Cannot create project yet: unrecognized map URL. Please paste a full Google Maps URL (with @lat,lng or !3d...!4d...) or exact lat, lng coordinates.',
          });
          return;
        }
      }
    }

    // Sync state as well before invoking onCreate
    setCenter(effectiveCenter);
    setLocationName(effectiveLocationName);
    setRecommendedZoom(effectiveZoom);

    const now = new Date().toISOString();
    const defaultPanel = equipment.panels[0];
    const defaultInverter = equipment.inverters[0];
    const climate = estimateClimateFromLatitude(effectiveCenter.lat);

    let roofs: SolarProject['roofs'] = [];
    let panels: SolarProject['panels'] = [];
    let assignments: SolarProject['electrical']['assignments'] = [];

    if (createInitialRoof && roofWidthM > 3 && roofLengthM > 3) {
      const roof = {
        id: `roof-${Date.now()}`,
        name: 'Main Roof',
        points: buildRectangleRoof(effectiveCenter, roofWidthM, roofLengthM, 180),
        visible: true,
        rules: {
          panelId: defaultPanel.id,
          orientation: 'landscape' as const,
          rowSpacingM: 0.65,
          moduleSpacingM: 0.04,
          setbackM: 1.5,
          azimuthDeg: effectiveCenter.lat >= 0 ? 180 : 0,
          tiltDeg: 10,
          rackingType: 'Fixed Tilt Racking' as const,
          heightM: 10,
          alignment: 'center' as const,
        },
      };
      roofs = [roof];
      panels = autoFillRoofPanels(roof, [], defaultPanel, effectiveCenter, 'grp-default');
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
      locationName:
        effectiveLocationName.trim() ||
        `${effectiveCenter.lat.toFixed(4)}, ${effectiveCenter.lng.toFixed(4)}`,
      center: effectiveCenter,
      zoom: effectiveZoom,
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
      currency: DEFAULT_CURRENCY,
      exchangeRateUsed: usdToPkrRate ?? getStoredUsdToPkrRate(),
      tariffPkrPerKwh: convertUsdRateToPkr(0.12, usdToPkrRate ?? getStoredUsdToPkrRate()),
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
              Site Location Search (Photon / OSM + Nominatim Fallback — Free)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                {searching ? (
                  <Loader2 className="w-3.5 h-3.5 text-amber-600 absolute left-2.5 top-1/2 -translate-y-1/2 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                )}
                <input
                  value={locationQuery}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setLocationQuery(nextVal);
                    if (mapUrlInput && !parseMapUrl(nextVal) && !parseDirectCoordinates(nextVal)) {
                      setMapUrlInput('');
                      setUrlStatus(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleGeocode();
                    }
                  }}
                  placeholder="Road, DHA/block, landmark, full address, or lat, lng..."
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
              <button
                type="button"
                onClick={() => setShowUrlBox((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 font-medium rounded-md border whitespace-nowrap transition-colors ${
                  showUrlBox
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                }`}
                title="Paste a full Google Maps URL, OpenStreetMap link, geo: link, or coordinates"
              >
                <Link2 className="w-3.5 h-3.5" />
                URL Map Location
              </button>
            </div>
            {showUrlBox && (
              <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Paste Full Map URL or Coordinates
                </label>
                <div className="flex gap-2">
                  <input
                    value={mapUrlInput}
                    onChange={(e) => {
                      setMapUrlInput(e.target.value);
                      if (urlStatus) setUrlStatus(null);
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      if (pasted) {
                        setMapUrlInput(pasted);
                        applyMapUrl(pasted);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyMapUrl();
                      }
                    }}
                    placeholder="https://www.google.com/maps/place/.../@24.97,67.06... or 24.976056, 67.06949"
                    className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-[11.5px] font-mono"
                  />
                  <button
                    type="button"
                    disabled={resolvingUrl}
                    onClick={() => applyMapUrl()}
                    className="px-3 py-1.5 font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md whitespace-nowrap text-[11.5px]"
                  >
                    {resolvingUrl ? 'Resolving...' : 'Use URL'}
                  </button>
                </div>
                {urlStatus && (
                  <div
                    className={`text-[11px] rounded px-2.5 py-2 border space-y-1.5 ${
                      urlStatus.kind === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200'
                    }`}
                  >
                    <p>{urlStatus.text}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {urlStatus.openUrl && (
                        <a
                          href={urlStatus.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 font-semibold text-amber-950 hover:bg-amber-100"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open in Google Maps
                        </a>
                      )}
                      {urlStatus.kind === 'warn' && locationName.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              const q = locationName.trim().replace(/,+$/, '');
                              setMapUrlInput('');
                              setUrlStatus(null);
                              setLocationQuery(q);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                          >
                            <Search className="w-3 h-3" />
                            Search &ldquo;{locationName.trim().replace(/,+$/, '')}&rdquo;
                          </button>
                        )}
                      {urlStatus.kind === 'warn' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMapUrlInput('');
                            setUrlStatus(null);
                            if (parseMapUrl(locationQuery)) {
                              setLocationQuery('');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-medium"
                        >
                          Clear Link &amp; Use Lat/Lng
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <p className="text-[10.5px] text-slate-500">
                  Works immediately with full Google Maps URLs (exact <code>!3d!4d</code> pin or <code>@lat,lng</code>), OpenStreetMap, Apple, Bing, Waze, <code>geo:</code> links, and <code>lat, lng</code> coordinates.
                </p>
              </div>
            )}
            {searchNotice && (
              <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                {searchNotice}
              </p>
            )}
            {searchError && <p className="text-[11px] text-amber-700">{searchError}</p>}
            {geoResults.length > 0 && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-48 overflow-y-auto eng-scroll">
                {geoResults.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setCenter({lat: r.lat, lng: r.lng});
                      setLocationName(r.shortLabel || r.title);
                      setRecommendedZoom(r.recommendedZoom);
                      skipNextAutoRef.current = true;
                      setLocationQuery(r.shortLabel || r.title);
                      setMapUrlInput('');
                      setUrlStatus(null);
                      setGeoResults([]);
                      setSearchNotice(r.isApproximate ? (r.approximateNote ?? '') : '');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-amber-50 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">{r.title}</span>
                        <span
                          className={`text-[9.5px] px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                            r.isApproximate
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : r.accuracy === 'coordinates' || r.accuracy === 'exact_address'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {r.accuracyLabel}
                        </span>
                      </div>
                      {r.subtitle && (
                        <div className="text-[10.5px] text-slate-600 leading-snug line-clamp-2">
                          {r.subtitle}
                        </div>
                      )}
                    </div>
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
                  placeholder="e.g. Clifton Block 5, Karachi"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Latitude</label>
                <input
                  type="number"
                  step="0.00001"
                  value={center.lat}
                  onChange={(e) => {
                    setCenter({...center, lat: parseFloat(e.target.value) || 0});
                    setMapUrlInput('');
                    setUrlStatus(null);
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Longitude</label>
                <input
                  type="number"
                  step="0.00001"
                  value={center.lng}
                  onChange={(e) => {
                    setCenter({...center, lng: parseFloat(e.target.value) || 0});
                    setMapUrlInput('');
                    setUrlStatus(null);
                  }}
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
            disabled={resolvingUrl}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-md"
          >
            {resolvingUrl ? 'Resolving Link...' : 'Create & Open Designer'}
          </button>
        </div>
      </form>
    </div>
  );
};
