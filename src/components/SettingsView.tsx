import React, {useState} from 'react';
import {Archive, Download, Eye, EyeOff, KeyRound, Lock, RotateCcw, ShieldCheck, Upload} from 'lucide-react';
import {changeStoredPin, isLegacyPinStored, isWeakPin} from '../utils/pinSecurity';
import {downloadVerifiedSourceZip} from '../utils/downloadZip';
import {exportLegacyUsdBackupJson, hasLegacyUsdBackup} from '../utils/storage';
import {
  CURRENCY_CODE,
  CURRENCY_SYMBOL,
  DEFAULT_USD_TO_PKR_RATE,
  ExchangeRateConfig,
  MAX_USD_TO_PKR_RATE,
  MIN_USD_TO_PKR_RATE,
  validateExchangeRate,
} from '../utils/currency';
import {SixDigitPinInput} from './PinLockScreen';

interface SettingsViewProps {
  exchangeRateConfig: ExchangeRateConfig;
  onUpdateExchangeRate: (newRate: number) => {ok: boolean; error?: string};
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetWorkspace: () => void;
  onLockNow: () => void;
  onPinNotice?: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  exchangeRateConfig,
  onUpdateExchangeRate,
  onExportBackup,
  onImportBackup,
  onResetWorkspace,
  onLockNow,
  onPinNotice,
}) => {
  const [showChangePin, setShowChangePin] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [changingPin, setChangingPin] = useState(false);
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [zipStatus, setZipStatus] = useState<{ok: boolean; text: string} | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [rateInput, setRateInput] = useState(String(exchangeRateConfig.usdToPkrRate));
  const [pendingRate, setPendingRate] = useState<number | null>(null);
  const [rateMsg, setRateMsg] = useState<{ok: boolean; text: string} | null>(null);
  const legacyMode = isLegacyPinStored();

  const handleRequestRateSave = (e: React.FormEvent) => {
    e.preventDefault();
    setRateMsg(null);
    const check = validateExchangeRate(rateInput);
    if (!check.ok || check.rate === undefined) {
      setPendingRate(null);
      setRateMsg({ok: false, text: check.error ?? 'Invalid exchange rate.'});
      return;
    }
    if (check.rate === exchangeRateConfig.usdToPkrRate) {
      setPendingRate(null);
      setRateMsg({ok: true, text: `Exchange rate is already set to 1 USD = ${check.rate} PKR.`});
      return;
    }
    setPendingRate(check.rate);
  };

  const handleConfirmRateSave = () => {
    if (pendingRate === null) return;
    const result = onUpdateExchangeRate(pendingRate);
    if (!result.ok) {
      setRateMsg({ok: false, text: result.error ?? 'Could not save exchange rate.'});
      setPendingRate(null);
      return;
    }
    setRateInput(String(pendingRate));
    setPendingRate(null);
    setRateMsg({
      ok: true,
      text: `Saved active exchange rate: 1 USD = ${pendingRate} PKR. Existing saved PKR prices and quotations remain unchanged.`,
    });
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    setZipStatus(null);
    const result = await downloadVerifiedSourceZip();
    setZipStatus({ok: result.ok, text: result.message});
    setDownloadingZip(false);
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setChangingPin(true);
    const result = await changeStoredPin(currentPin, newPin, confirmNewPin);
    setChangingPin(false);
    if (!result.ok) {
      setMsg({ok: false, text: result.error ?? 'Could not update PIN.'});
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setConfirmNewPin('');
    setShowChangePin(false);
    const okText = 'PIN updated successfully with a fresh salted PBKDF2-SHA256 hash.';
    setMsg({ok: true, text: okText});
    onPinNotice?.('Your 6-digit PIN was updated.');
  };

  return (
    <div className="flex-1 overflow-y-auto eng-scroll bg-[#f4f6f8] p-6 lg:p-8">
      <div className="max-w-[920px] mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Settings, Privacy & Hosting Guide
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Local data backup, mandatory 6-digit PIN security, and free data-provider documentation.
          </p>
        </div>

        {/* Private Access Lock */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">PIN Lock Security</h2>
            </div>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-0.5">
              Protected · Salted PBKDF2-SHA256
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Your workspace requires a 6-digit PIN on every visit or page reload. The PIN is stored solely as a salted PBKDF2-SHA256 hash (never in plain text). Note: client-side browser locks protect against casual device access, not forensic inspection of browser storage — keep exported JSON backups for critical records.
          </p>

          {msg && (
            <p
              className={`text-xs px-3 py-2 rounded border ${
                msg.ok
                  ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                  : 'text-red-700 bg-red-50 border-red-200'
              }`}
            >
              {msg.text}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLockNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-md"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Now
            </button>
            <button
              type="button"
              onClick={() => {
                setMsg(null);
                setCurrentPin('');
                setNewPin('');
                setConfirmNewPin('');
                setShowChangePin((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              {showChangePin ? 'Cancel Change PIN' : 'Change PIN'}
            </button>
          </div>

          {showChangePin && (
            <form
              onSubmit={handleChangePinSubmit}
              className="max-w-md border border-slate-200 bg-slate-50/70 rounded-lg p-4 space-y-4"
            >
              <div className="text-xs font-semibold text-slate-900">
                Change Your 6-Digit PIN
              </div>

              <SixDigitPinInput
                idPrefix="change-current"
                label="Current PIN"
                value={currentPin}
                onChange={setCurrentPin}
                showDigits={showDigits}
                autoFocus
                disabled={changingPin}
                allowVariableLength={legacyMode}
              />

              <SixDigitPinInput
                idPrefix="change-new"
                label="New 6-Digit PIN"
                value={newPin}
                onChange={setNewPin}
                showDigits={showDigits}
                disabled={changingPin}
              />

              <SixDigitPinInput
                idPrefix="change-confirm"
                label="Confirm New 6-Digit PIN"
                value={confirmNewPin}
                onChange={setConfirmNewPin}
                showDigits={showDigits}
                disabled={changingPin}
              />

              {newPin.length === 6 && isWeakPin(newPin) && (
                <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                  Tip: Avoid repeated or sequential digits for a stronger PIN.
                </p>
              )}

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowDigits((s) => !s)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium"
                >
                  {showDigits ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showDigits ? 'Hide digits' : 'Show digits'}
                </button>
                <button
                  type="submit"
                  disabled={
                    changingPin ||
                    (legacyMode ? currentPin.length === 0 : currentPin.length !== 6) ||
                    newPin.length !== 6 ||
                    confirmNewPin.length !== 6
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-md"
                >
                  {changingPin ? 'Updating...' : 'Update PIN'}
                </button>
              </div>
            </form>
          )}

          <p className="text-[11px] text-slate-400">
            Forgot your PIN? Click <strong>Lock Now</strong> and use <strong>Forgot PIN / Reset Access</strong> on the login screen (requires warning acknowledgement and wipes locally saved data so a fresh PIN can be created).
          </p>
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

        {/* Default Currency & Editable USD-to-PKR Exchange Rate */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Currency &amp; Exchange Rate</h2>
            <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-0.5 font-mono tabular-nums">
              Active: 1 USD = {exchangeRateConfig.usdToPkrRate} PKR
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Base Currency</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {CURRENCY_CODE} ({CURRENCY_SYMBOL})
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Exchange Currency</div>
              <div className="font-semibold text-slate-900 mt-0.5">USD ($)</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Active Exchange Rate</div>
              <div className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                1 USD = {exchangeRateConfig.usdToPkrRate} PKR
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                {exchangeRateConfig.updatedAt
                  ? `Updated ${new Date(exchangeRateConfig.updatedAt).toLocaleDateString()}`
                  : `Default initial rate (${DEFAULT_USD_TO_PKR_RATE} PKR)`}
              </div>
            </div>
          </div>

          <form onSubmit={handleRequestRateSave} className="space-y-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-56">
                <label
                  htmlFor="usd-pkr-rate-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  USD to PKR Rate (PKR per 1 USD)
                </label>
                <input
                  id="usd-pkr-rate-input"
                  type="number"
                  step="0.01"
                  min={MIN_USD_TO_PKR_RATE}
                  max={MAX_USD_TO_PKR_RATE}
                  value={rateInput}
                  onChange={(e) => {
                    setRateInput(e.target.value);
                    setPendingRate(null);
                    setRateMsg(null);
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap"
              >
                Save Changes
              </button>
              {rateInput !== String(DEFAULT_USD_TO_PKR_RATE) && (
                <button
                  type="button"
                  onClick={() => {
                    setRateInput(String(DEFAULT_USD_TO_PKR_RATE));
                    setPendingRate(null);
                    setRateMsg(null);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  Reset to {DEFAULT_USD_TO_PKR_RATE}
                </button>
              )}
            </div>

            {pendingRate !== null && (
              <div className="bg-amber-50 border border-amber-300 rounded-md p-3.5 text-xs text-amber-950 space-y-2.5">
                <div className="font-semibold">
                  Confirm Exchange Rate Change
                </div>
                <p className="leading-relaxed">
                  Update the active exchange rate from{' '}
                  <strong className="font-mono">1 USD = {exchangeRateConfig.usdToPkrRate} PKR</strong>{' '}
                  to <strong className="font-mono">1 USD = {pendingRate} PKR</strong>? Existing saved PKR equipment prices, projects, and customer quotations will <strong>not</strong> be changed — only future USD-to-PKR conversions will use this new rate.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmRateSave}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
                  >
                    Confirm &amp; Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRate(null)}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {rateMsg && (
              <p
                className={`text-xs px-3 py-2 rounded border ${
                  rateMsg.ok
                    ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                    : 'text-red-700 bg-red-50 border-red-200'
                }`}
              >
                {rateMsg.text}
              </p>
            )}
          </form>

          <p className="text-xs text-slate-500 leading-relaxed">
            Stored locally in this browser (no API key or internet required; independent per browser profile). Changing the rate never recalculates or overwrites existing saved PKR prices, customer quotations, or previously migrated USD records. All amounts display as Pakistani Rupees (e.g. <span className="font-mono">Rs. 1,250,000</span>).
          </p>

          {hasLegacyUsdBackup() && (
            <button
              type="button"
              onClick={() => {
                const ok = exportLegacyUsdBackupJson();
                onPinNotice?.(
                  ok
                    ? 'Downloaded original pre-migration USD backup.'
                    : 'No pre-migration USD backup found.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download Original Pre-Migration USD Backup
            </button>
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
              <div className="font-semibold text-slate-800">Photon (Komoot) &amp; OpenStreetMap Nominatim Geocoding</div>
              <p className="text-slate-600 mt-0.5">
                Cost: Free, no API key required. Primary live autocomplete uses Photon (OpenStreetMap data); automatic fallback uses Nominatim (throttled to ≥1.1s between requests per usage policy). Supports worldwide search, Pakistani address variations, direct coordinates (<span className="font-mono">lat, lng</span>), and honest accuracy badges. Attribution © OpenStreetMap contributors displayed automatically.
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
