import React, {useState} from 'react';
import {Archive, Download, Lock, RotateCcw, ShieldCheck, Unlock, Upload} from 'lucide-react';
import {getStoredPinHash, setStoredPin} from '../utils/storage';
import {downloadVerifiedSourceZip} from '../utils/downloadZip';

interface SettingsViewProps {
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetWorkspace: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onExportBackup,
  onImportBackup,
  onResetWorkspace,
}) => {
  const [hasPin, setHasPin] = useState(Boolean(getStoredPinHash()));
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [zipStatus, setZipStatus] = useState<{ok: boolean; text: string} | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    setZipStatus(null);
    const result = await downloadVerifiedSourceZip();
    setZipStatus({ok: result.ok, text: result.message});
    setDownloadingZip(false);
  };

  const handleSetPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      setMsg('PIN must be at least 4 characters.');
      return;
    }
    setStoredPin(newPin.trim());
    setHasPin(true);
    setNewPin('');
    setMsg('Private browser PIN lock enabled. You will be prompted when reopening this app.');
  };

  const handleRemovePin = () => {
    setStoredPin(null);
    setHasPin(false);
    setMsg('Browser PIN lock removed.');
  };

  return (
    <div className="flex-1 overflow-y-auto eng-scroll bg-[#f4f6f8] p-6 lg:p-8">
      <div className="max-w-[920px] mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Settings, Privacy & Hosting Guide
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Local data backup, optional browser access lock, and free data-provider documentation.
          </p>
        </div>

        {/* Private Access Lock */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">Private Browser Access Lock</h2>
            </div>
            <span className="text-xs font-medium text-slate-600">
              {hasPin ? 'Lock enabled' : 'Unlocked'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Adds a local PIN screen so casual visitors on your computer cannot view your saved projects. Note: client-side storage is not server-grade encryption — for strict privacy on shared computers, keep projects in exported JSON backups.
          </p>
          {msg && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">{msg}</p>}
          {hasPin ? (
            <button
              onClick={handleRemovePin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Unlock className="w-3.5 h-3.5" />
              Remove PIN Lock
            </button>
          ) : (
            <form onSubmit={handleSetPin} className="flex items-center gap-2">
              <input
                type="password"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Enter 4+ digit PIN"
                className="w-48 px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-md"
              >
                <Lock className="w-3.5 h-3.5" />
                Enable Lock
              </button>
            </form>
          )}
        </section>

        {/* Complete Source Code ZIP Download */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">Download Complete Source Code (ZIP)</h2>
          </div>
          <p className="text-xs text-slate-500">
            Includes all React/TypeScript source files, components, solar geometry & electrical engines, equipment database, CSS, SVG favicon, <span className="font-mono">package.json</span>, <span className="font-mono">package-lock.json</span>, <span className="font-mono">vite.config.ts</span>, <span className="font-mono">tsconfig.json</span>, GitHub Pages workflow (<span className="font-mono">.github/workflows/deploy.yml</span>), and <span className="font-mono">README.md</span>. Excludes <span className="font-mono">node_modules</span> for a compact download.
          </p>
          <button
            onClick={handleDownloadZip}
            disabled={downloadingZip}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingZip ? 'Verifying & Downloading...' : 'Download my-solar-designer-source.zip'}
          </button>
          {zipStatus && (
            <p
              className={`text-xs px-3 py-1.5 rounded border ${
                zipStatus.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {zipStatus.text}
            </p>
          )}
        </section>

        {/* Backup & Restore */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Backup & Restore Workspace</h2>
          <p className="text-xs text-slate-500">
            All projects, customers, and custom equipment specs are stored in your browser&apos;s <span className="font-mono">localStorage</span> (100% free, zero cloud database subscription). Export a JSON backup regularly to move data between your Windows PC and GitHub Pages site.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              Download Full JSON Backup
            </button>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50">
              <Upload className="w-3.5 h-3.5" />
              Restore from JSON
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportBackup(f);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
            </label>
            {confirmReset ? (
              <button
                onClick={() => {
                  onResetWorkspace();
                  setConfirmReset(false);
                }}
                onBlur={() => setConfirmReset(false)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                Confirm Reset to Demo Projects
              </button>
            ) : (
              <button
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 ml-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
            )}
          </div>
        </section>

        {/* Free Map & Solar Resource Providers */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            Free Data Providers, Attribution & Usage Limits
          </h2>
          <div className="divide-y divide-slate-100">
            <div className="py-2.5">
              <div className="font-semibold text-slate-800">Esri World Imagery (Satellite Tiles)</div>
              <p className="text-slate-600 mt-0.5">
                Cost: Free public access (no API key required for low-volume personal/internal viewing). Attribution required on map (displayed automatically). Subject to Esri fair-use guidelines; for high-traffic commercial SaaS redistribution, consider switching to MapTiler or ArcGIS Location Platform free/paid plans.
              </p>
            </div>
            <div className="py-2.5">
              <div className="font-semibold text-slate-800">OpenStreetMap & Nominatim Geocoding</div>
              <p className="text-slate-600 mt-0.5">
                Cost: Free, no API key required. Limit: 1 request/second per Nominatim usage policy. Attribution © OpenStreetMap contributors displayed automatically.
              </p>
            </div>
            <div className="py-2.5">
              <div className="font-semibold text-slate-800">NASA POWER Solar Climatology API</div>
              <p className="text-slate-600 mt-0.5">
                Cost: Free public scientific API (no API key required, CORS-enabled). Provides monthly GHI and ambient temperature averages worldwide. When offline, the app falls back transparently to a labeled latitude clear-sky estimate.
              </p>
            </div>
            <div className="py-2.5">
              <div className="font-semibold text-slate-800">GitHub Pages Static Architecture Note</div>
              <p className="text-slate-600 mt-0.5">
                Because GitHub Pages serves static browser apps with no server backend, Python libraries like <span className="font-mono">pvlib</span> and PostgreSQL/SQLite cannot execute directly on GitHub Pages. Instead, this app implements equivalent solar transposition, temperature-dependent stringing, cable voltage drop, PDF generation, and persistent <span className="font-mono">localStorage</span> + JSON backups natively in TypeScript right inside your browser.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
