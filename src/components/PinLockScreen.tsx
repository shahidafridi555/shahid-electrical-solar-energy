import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  getPinLockoutState,
  isLegacyPinStored,
  isValidSixDigitPin,
  isWeakPin,
  resetAccessAndLocalData,
  saveNewPin,
  verifyStoredPin,
} from '../utils/pinSecurity';

export interface SixDigitPinInputProps {
  idPrefix: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  showDigits: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  allowVariableLength?: boolean;
  placeholder?: string;
}

export const SixDigitPinInput: React.FC<SixDigitPinInputProps> = ({
  idPrefix,
  label,
  value,
  onChange,
  showDigits,
  autoFocus,
  disabled,
  allowVariableLength,
  placeholder,
}) => {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (autoFocus && !allowVariableLength) {
      const idx = Math.min(value.length, 5);
      refs.current[idx]?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, allowVariableLength]);

  if (allowVariableLength) {
    return (
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-legacy`} className="block text-xs font-medium text-slate-700">
          {label}
        </label>
        <input
          id={`${idPrefix}-legacy`}
          type={showDigits ? 'text' : 'password'}
          inputMode="text"
          autoComplete="current-password"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? 'Enter your existing PIN'}
          className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 disabled:bg-slate-100"
        />
      </div>
    );
  }

  const digits = Array.from({length: 6}, (_, i) => value[i] ?? '');

  const setDigitAt = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const arr = digits.slice();
      arr[index] = '';
      onChange(arr.join('').slice(0, 6));
      return;
    }

    const arr = digits.slice();
    const firstEmpty = value.length;

    // Replacing a single digit when browser appends to existing value (e.g., "2" -> "29")
    if (cleaned.length === 2 && digits[index]) {
      const replacement = cleaned[0] === digits[index] ? cleaned[1] : cleaned[0];
      arr[index] = replacement;
      onChange(arr.join('').slice(0, 6));
      refs.current[Math.min(index + 1, 5)]?.focus();
      return;
    }

    // Handle typing or pasting multiple digits while keeping entries contiguous
    let cursor = cleaned.length >= 3 ? 0 : Math.min(index, firstEmpty);
    for (const ch of cleaned) {
      if (cursor >= 6) break;
      arr[cursor] = ch;
      cursor++;
    }
    const next = arr.join('').slice(0, 6);
    onChange(next);
    refs.current[Math.min(cursor, 5)]?.focus();
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const arr = digits.slice();
        arr[index] = '';
        onChange(arr.join(''));
      } else if (index > 0) {
        const arr = digits.slice();
        arr[index - 1] = '';
        onChange(arr.join(''));
        refs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, 5)]?.focus();
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={`${idPrefix}-0`} className="block text-xs font-medium text-slate-700">
        {label}
      </label>
      <div className="grid grid-cols-6 gap-2" role="group" aria-label={label}>
        {digits.map((d, i) => (
          <input
            key={i}
            id={`${idPrefix}-${i}`}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type={showDigits ? 'text' : 'password'}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoComplete="one-time-code"
            disabled={disabled}
            value={d}
            aria-label={`${label} digit ${i + 1}`}
            onChange={(e) => setDigitAt(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full h-11 sm:h-12 text-center text-lg font-mono font-semibold text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 disabled:bg-slate-100 disabled:text-slate-400 transition-colors"
          />
        ))}
      </div>
    </div>
  );
};

interface PinLockScreenProps {
  mode: 'setup' | 'unlock';
  onAuthenticated: (notice?: string) => void;
  onResetComplete: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  mode,
  onAuthenticated,
  onResetComplete,
}) => {
  const [view, setView] = useState<'setup' | 'unlock' | 'forgot'>(mode);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetAck, setResetAck] = useState(false);
  const [resetText, setResetText] = useState('');
  const [cooldownSec, setCooldownSec] = useState(() => {
    const {lockedUntilMs} = getPinLockoutState();
    return lockedUntilMs > Date.now() ? Math.ceil((lockedUntilMs - Date.now()) / 1000) : 0;
  });

  const legacyMode = mode === 'unlock' && isLegacyPinStored();

  useEffect(() => {
    setView(mode);
    setPin('');
    setConfirmPin('');
    setError('');
    setResetAck(false);
    setResetText('');
  }, [mode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      const {lockedUntilMs} = getPinLockoutState();
      const left = lockedUntilMs > Date.now() ? Math.ceil((lockedUntilMs - Date.now()) / 1000) : 0;
      setCooldownSec(left);
      if (left === 0) setError('');
    }, 500);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidSixDigitPin(pin)) {
      setError('Please enter a 6-digit numeric PIN (digits 0–9 only).');
      return;
    }
    if (pin !== confirmPin) {
      setError('Both PIN entries must match. Please re-enter and confirm your PIN.');
      return;
    }
    setSubmitting(true);
    const result = await saveNewPin(pin);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? 'Unable to save PIN.');
      return;
    }
    setPin('');
    setConfirmPin('');
    onAuthenticated('6-digit PIN created and saved securely.');
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSec > 0) return;
    setError('');
    if (!legacyMode && !isValidSixDigitPin(pin)) {
      setError('Enter all 6 digits of your PIN to unlock.');
      return;
    }
    if (legacyMode && pin.trim().length === 0) {
      setError('Enter your existing PIN to unlock.');
      return;
    }
    setSubmitting(true);
    const result = await verifyStoredPin(pin, {enforceLockout: true});
    setSubmitting(false);
    if (!result.ok) {
      if (result.lockout && result.lockout.lockedUntilMs > Date.now()) {
        setCooldownSec(Math.ceil((result.lockout.lockedUntilMs - Date.now()) / 1000));
      }
      setPin('');
      setError(result.error ?? 'Incorrect PIN. Please try again.');
      return;
    }
    setPin('');
    onAuthenticated(
      result.migrated
        ? 'Unlocked — your PIN protection was automatically upgraded to salted PBKDF2 hashing.'
        : undefined
    );
  };

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetAck || resetText.trim().toUpperCase() !== 'RESET') {
      setError('Check the warning acknowledgement box and type RESET to continue.');
      return;
    }
    resetAccessAndLocalData();
    setPin('');
    setConfirmPin('');
    setError('');
    setResetAck(false);
    setResetText('');
    setCooldownSec(0);
    onResetComplete();
  };

  const showWeakHint = view === 'setup' && isValidSixDigitPin(pin) && isWeakPin(pin);

  return (
    <div className="min-h-screen w-full bg-[#1c2127] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200/80 overflow-hidden">
        {/* Brand Header Strip */}
        <div className="bg-[#14181d] px-6 py-5 border-b-2 border-amber-600 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sun className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold leading-tight text-white">
              Shahid Electrical Solar Energy
            </h1>
            <p className="text-[11.5px] text-slate-400 mt-0.5">
              Commercial &amp; Industrial Solar PV Design Platform
            </p>
          </div>
        </div>

        {/* First-Launch: Create Your PIN */}
        {view === 'setup' && (
          <form onSubmit={handleSetupSubmit} className="p-6 space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <ShieldCheck className="w-4 h-4" />
                First-Time Security Setup
              </div>
              <h2 className="text-lg font-bold text-slate-900">Create Your PIN</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Set a private 6-digit PIN to protect this workspace. There is no default PIN — your PIN is stored as a salted PBKDF2-SHA256 hash and is required on every visit or reload.
              </p>
            </div>

            <div className="space-y-4">
              <SixDigitPinInput
                idPrefix="setup-pin"
                label="New 6-Digit PIN"
                value={pin}
                onChange={setPin}
                showDigits={showDigits}
                autoFocus
                disabled={submitting}
              />

              <SixDigitPinInput
                idPrefix="confirm-pin"
                label="Confirm 6-Digit PIN"
                value={confirmPin}
                onChange={setConfirmPin}
                showDigits={showDigits}
                disabled={submitting}
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowDigits((s) => !s)}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium"
              >
                {showDigits ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showDigits ? 'Hide digits' : 'Show digits'}
              </button>
              <span className="font-mono text-[11px] text-slate-400">
                {pin.length}/6 digits
              </span>
            </div>

            {showWeakHint && (
              <p className="text-[11.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Tip: This PIN is easy to guess (repeated or sequential digits). Consider picking a less predictable 6-digit combination.
              </p>
            )}

            {error && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || pin.length !== 6 || confirmPin.length !== 6}
              className="w-full py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors shadow-xs"
            >
              {submitting ? 'Securing PIN...' : 'Save PIN & Open Workspace'}
            </button>

            <p className="text-[11px] text-slate-400 text-center leading-relaxed">
              Protected locally in this browser. Keep regular JSON backups so your projects remain safe even if you ever reset access.
            </p>
          </form>
        )}

        {/* Returning Visit: Unlock with PIN */}
        {view === 'unlock' && (
          <form onSubmit={handleUnlockSubmit} className="p-6 space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <Lock className="w-4 h-4" />
                Workspace Locked
              </div>
              <h2 className="text-lg font-bold text-slate-900">Enter Your PIN</h2>
              <p className="text-xs text-slate-500">
                {legacyMode
                  ? 'Enter your previously saved PIN to unlock. It will be upgraded automatically to salted PBKDF2 security.'
                  : 'Enter your 6-digit PIN to access projects, customers, and solar designs.'}
              </p>
            </div>

            <SixDigitPinInput
              idPrefix="unlock-pin"
              label={legacyMode ? 'Existing PIN' : '6-Digit PIN'}
              value={pin}
              onChange={setPin}
              showDigits={showDigits}
              autoFocus
              disabled={submitting || cooldownSec > 0}
              allowVariableLength={legacyMode}
            />

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowDigits((s) => !s)}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium"
              >
                {showDigits ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showDigits ? 'Hide digits' : 'Show digits'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setResetAck(false);
                  setResetText('');
                  setView('forgot');
                }}
                className="text-amber-700 hover:text-amber-800 font-semibold hover:underline"
              >
                Forgot PIN / Reset Access
              </button>
            </div>

            {cooldownSec > 0 && (
              <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md px-3 py-2">
                Temporarily paused after multiple failed attempts. Retry in{' '}
                <span className="font-mono font-semibold">{cooldownSec}s</span>.
              </p>
            )}

            {error && cooldownSec === 0 && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                cooldownSec > 0 ||
                (legacyMode ? pin.trim().length === 0 : pin.length !== 6)
              }
              className="w-full py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors shadow-xs"
            >
              {submitting ? 'Verifying...' : 'Unlock Workspace'}
            </button>
          </form>
        )}

        {/* Recovery Flow: Forgot PIN / Reset Access */}
        {view === 'forgot' && (
          <form onSubmit={handleConfirmReset} className="p-6 space-y-4">
            <button
              type="button"
              onClick={() => {
                setError('');
                setView('unlock');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to PIN Login
            </button>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                <AlertTriangle className="w-4 h-4" />
                Access Recovery Warning
              </div>
              <h2 className="text-lg font-bold text-slate-900">Forgot PIN / Reset Access</h2>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-xs text-red-900 space-y-2 leading-relaxed">
              <p className="font-semibold">
                Because your PIN is securely hashed with no backdoor or default PIN, it cannot be viewed or recovered.
              </p>
              <p>
                Resetting access will remove the saved PIN lock and <strong>erase locally saved application data</strong> (projects, customers, and custom equipment) in this browser so you can start safely and create a new 6-digit PIN.
              </p>
              <p className="text-red-800">
                Previously downloaded JSON backup files on your computer are not affected and can be restored from the dashboard after creating a new PIN.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={resetAck}
                onChange={(e) => setResetAck(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
              />
              <span>
                I understand that resetting access erases the saved PIN and locally stored workspace data in this browser.
              </span>
            </label>

            <div className="space-y-1">
              <label htmlFor="reset-confirm-input" className="block text-xs font-medium text-slate-700">
                Type <span className="font-mono font-bold text-red-700">RESET</span> to confirm
              </label>
              <input
                id="reset-confirm-input"
                type="text"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder="RESET"
                autoComplete="off"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!resetAck || resetText.trim().toUpperCase() !== 'RESET'}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Erase Local Data &amp; Create New PIN
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
