/**
 * Client-side PIN security utilities for Shahid Electrical Solar Energy.
 *
 * Uses the browser's built-in Web Crypto API (PBKDF2-SHA256 with a unique
 * 128-bit random salt and 210,000 iterations) so the plaintext PIN is never
 * stored in localStorage.
 *
 * Note: Because this application runs as a static browser app (no backend
 * server), this PIN lock protects against casual local access on shared
 * devices rather than forensic attacks with full browser DevTools access.
 */

export const PIN_STORAGE_KEY = 'msd_access_pin_v1';
export const PIN_LOCKOUT_KEY = 'msd_pin_lockout_v1';

const WORKSPACE_DATA_KEYS = [
  'msd_projects_v1',
  'msd_customers_v1',
  'msd_equipment_v1',
];

const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export interface PinHashRecord {
  v: 2;
  alg: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface PinLockoutState {
  failedAttempts: number;
  lockedUntilMs: number;
}

export interface PinVerifyResult {
  ok: boolean;
  migrated?: boolean;
  error?: string;
  lockout?: PinLockoutState;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function parsePinRecord(raw: string | null): PinHashRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PinHashRecord>;
    if (
      parsed &&
      parsed.v === 2 &&
      parsed.alg === 'PBKDF2-SHA256' &&
      typeof parsed.iterations === 'number' &&
      parsed.iterations >= 100_000 &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string'
    ) {
      return parsed as PinHashRecord;
    }
  } catch {
    // Non-JSON legacy format handled separately
  }
  return null;
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  );
}

export function isValidSixDigitPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

export function isWeakPin(pin: string): boolean {
  if (!isValidSixDigitPin(pin)) return false;
  // Detect all-same digits (e.g., 000000, 111111) or simple straight sequences
  if (/^(\d)\1{5}$/.test(pin)) return true;
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return true;
  return false;
}

export function hasConfiguredPin(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function isLegacyPinStored(): boolean {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return false;
    return parsePinRecord(raw) === null;
  } catch {
    return false;
  }
}

async function derivePbkdf2Hash(
  pin: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  if (!isWebCryptoAvailable()) {
    throw new Error(
      'Secure hashing (Web Crypto API) requires HTTPS or http://localhost. Please reopen this app over a secure connection.'
    );
  }
  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  // Copy into a fresh ArrayBuffer-backed Uint8Array for strict BufferSource typing
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS
  );
  return new Uint8Array(bits);
}

/**
 * Create and persist a salted PBKDF2-SHA256 hash record for a validated PIN.
 * Plaintext PIN is never stored or logged.
 */
export async function createPinHashRecord(pin: string): Promise<PinHashRecord> {
  const salt = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(salt);
  const hashBytes = await derivePbkdf2Hash(pin, salt, PBKDF2_ITERATIONS);
  return {
    v: 2,
    alg: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hashBytes),
    updatedAt: new Date().toISOString(),
  };
}

export async function saveNewPin(pin: string): Promise<{ok: boolean; error?: string}> {
  if (!isValidSixDigitPin(pin)) {
    return {ok: false, error: 'PIN must be exactly 6 numeric digits (0–9).'};
  }
  if (!isWebCryptoAvailable()) {
    return {
      ok: false,
      error:
        'Secure browser hashing requires HTTPS or http://localhost. Open this app securely to set a PIN.',
    };
  }
  try {
    const record = await createPinHashRecord(pin);
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(record));
    clearPinLockout();
    return {ok: true};
  } catch {
    return {ok: false, error: 'Could not save PIN to browser storage. Check storage permissions.'};
  }
}

export function getPinLockoutState(): PinLockoutState {
  try {
    const raw = localStorage.getItem(PIN_LOCKOUT_KEY);
    if (!raw) return {failedAttempts: 0, lockedUntilMs: 0};
    const parsed = JSON.parse(raw) as Partial<PinLockoutState>;
    const failedAttempts =
      typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
        ? Math.floor(parsed.failedAttempts)
        : 0;
    const lockedUntilMs =
      typeof parsed.lockedUntilMs === 'number' && parsed.lockedUntilMs > 0
        ? parsed.lockedUntilMs
        : 0;
    return {failedAttempts, lockedUntilMs};
  } catch {
    return {failedAttempts: 0, lockedUntilMs: 0};
  }
}

export function clearPinLockout(): void {
  try {
    localStorage.removeItem(PIN_LOCKOUT_KEY);
  } catch {
    // Ignore storage error
  }
}

function recordFailedPinAttempt(): PinLockoutState {
  const prev = getPinLockoutState();
  const failedAttempts = prev.failedAttempts + 1;
  let cooldownMs = 0;
  if (failedAttempts >= 10) cooldownMs = 5 * 60 * 1000;
  else if (failedAttempts >= 8) cooldownMs = 2 * 60 * 1000;
  else if (failedAttempts >= 5) cooldownMs = 30 * 1000;

  const next: PinLockoutState = {
    failedAttempts,
    lockedUntilMs: cooldownMs > 0 ? Date.now() + cooldownMs : 0,
  };
  try {
    localStorage.setItem(PIN_LOCKOUT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}

export async function verifyStoredPin(
  pin: string,
  options?: {enforceLockout?: boolean}
): Promise<PinVerifyResult> {
  const enforceLockout = options?.enforceLockout !== false;

  if (enforceLockout) {
    const lockout = getPinLockoutState();
    if (lockout.lockedUntilMs > Date.now()) {
      const secs = Math.ceil((lockout.lockedUntilMs - Date.now()) / 1000);
      return {
        ok: false,
        error: `Too many incorrect attempts. Please wait ${secs}s before trying again.`,
        lockout,
      };
    }
  }

  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PIN_STORAGE_KEY);
  } catch {
    return {ok: false, error: 'Unable to access browser storage.'};
  }

  if (!raw) {
    return {ok: false, error: 'No PIN is configured yet.'};
  }

  const record = parsePinRecord(raw);
  if (record) {
    if (!isWebCryptoAvailable()) {
      return {
        ok: false,
        error: 'Secure browser hashing requires HTTPS or http://localhost.',
      };
    }
    try {
      const salt = base64ToBytes(record.salt);
      const expected = base64ToBytes(record.hash);
      const derived = await derivePbkdf2Hash(pin, salt, record.iterations);
      const match = timingSafeEqual(derived, expected);
      if (match) {
        clearPinLockout();
        return {ok: true};
      }
      const nextLockout = enforceLockout ? recordFailedPinAttempt() : undefined;
      return {
        ok: false,
        error:
          nextLockout && nextLockout.lockedUntilMs > Date.now()
            ? `Incorrect PIN. Temporarily locked for ${Math.ceil(
                (nextLockout.lockedUntilMs - Date.now()) / 1000
              )}s.`
            : 'Incorrect PIN. Please try again.',
        lockout: nextLockout,
      };
    } catch {
      return {ok: false, error: 'Could not verify PIN hash.'};
    }
  }

  // Legacy migration path (old base64 marker format -> upgrade to salted PBKDF2-SHA256)
  try {
    const enc = new TextEncoder();
    const expectedBytes = enc.encode(raw);
    const candidateBytes = enc.encode(btoa(`msd:${pin}`));
    const match = timingSafeEqual(expectedBytes, candidateBytes);
    if (match) {
      let migrated = false;
      if (isWebCryptoAvailable()) {
        try {
          const upgraded = await createPinHashRecord(pin);
          localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(upgraded));
          migrated = true;
        } catch {
          // Keep unlocked even if upgrade fails
        }
      }
      clearPinLockout();
      return {ok: true, migrated};
    }
    const nextLockout = enforceLockout ? recordFailedPinAttempt() : undefined;
    return {
      ok: false,
      error: 'Incorrect PIN. Please try again.',
      lockout: nextLockout,
    };
  } catch {
    return {ok: false, error: 'Could not verify stored PIN format.'};
  }
}

export async function changeStoredPin(
  currentPin: string,
  newPin: string,
  confirmPin: string
): Promise<{ok: boolean; error?: string}> {
  const verified = await verifyStoredPin(currentPin, {enforceLockout: true});
  if (!verified.ok) {
    return {ok: false, error: verified.error ?? 'Current PIN is incorrect.'};
  }
  if (!isValidSixDigitPin(newPin)) {
    return {ok: false, error: 'New PIN must be exactly 6 numeric digits (0–9).'};
  }
  if (newPin !== confirmPin) {
    return {ok: false, error: 'New PIN and confirmation do not match.'};
  }
  if (newPin === currentPin) {
    return {ok: false, error: 'Please choose a different 6-digit PIN from your current PIN.'};
  }
  return saveNewPin(newPin);
}

/**
 * Forgot PIN / Reset Access recovery handler.
 * Permanently clears the saved PIN lock, lockout state, and locally saved
 * workspace records so a new PIN can be created safely from a clean state.
 */
export function resetAccessAndLocalData(): void {
  try {
    for (const key of WORKSPACE_DATA_KEYS) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(PIN_STORAGE_KEY);
    localStorage.removeItem(PIN_LOCKOUT_KEY);
  } catch {
    // Ignore storage error
  }
}
