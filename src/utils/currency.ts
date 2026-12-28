/**
 * Currency configuration, persistence, and formatting utilities for
 * Shahid Electrical Solar Energy.
 *
 * - Base currency: Pakistani Rupees (PKR / Rs.).
 * - Exchange currency: US Dollars (USD).
 * - Default initial reference rate: 1 USD = 278 PKR (editable in Settings).
 * - Stored locally per browser profile (no API key, paid service, or internet needed).
 * - Changing the exchange rate affects FUTURE USD-to-PKR conversions only.
 *   Existing saved PKR equipment prices, projects, and quotations are never altered.
 */

export type CurrencyCode = 'PKR' | 'USD';

export const DEFAULT_CURRENCY: CurrencyCode = 'PKR';
export const CURRENCY_CODE = 'PKR';
export const CURRENCY_SYMBOL = 'Rs.';

/** Default initial USD-to-PKR exchange rate (PKR per 1 USD). */
export const DEFAULT_USD_TO_PKR_RATE = 278;

/** Backwards-compatible default constant alias. */
export const USD_TO_PKR_RATE = DEFAULT_USD_TO_PKR_RATE;

export const EXCHANGE_RATE_STORAGE_KEY = 'msd_usd_to_pkr_rate_v1';

export const MIN_USD_TO_PKR_RATE = 1;
export const MAX_USD_TO_PKR_RATE = 10000;

export interface ExchangeRateConfig {
  usdToPkrRate: number;
  updatedAt: string; // empty string when using initial default (never modified)
}

/** Validate a candidate USD-to-PKR exchange rate input. */
export function validateExchangeRate(input: number | string): {
  ok: boolean;
  rate?: number;
  error?: string;
} {
  const num = typeof input === 'number' ? input : parseFloat(String(input).trim());
  if (!Number.isFinite(num)) {
    return {ok: false, error: 'Please enter a valid numeric exchange rate.'};
  }
  if (num < MIN_USD_TO_PKR_RATE) {
    return {ok: false, error: `Exchange rate must be at least ${MIN_USD_TO_PKR_RATE} PKR per USD.`};
  }
  if (num > MAX_USD_TO_PKR_RATE) {
    return {ok: false, error: `Exchange rate cannot exceed ${MAX_USD_TO_PKR_RATE.toLocaleString('en-US')} PKR per USD.`};
  }
  const rounded = Math.round(num * 100) / 100;
  return {ok: true, rate: rounded};
}

/** Read the persisted USD-to-PKR exchange rate config from localStorage. */
export function getExchangeRateConfig(): ExchangeRateConfig {
  try {
    const raw = localStorage.getItem(EXCHANGE_RATE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ExchangeRateConfig>;
      const check = validateExchangeRate(parsed?.usdToPkrRate ?? NaN);
      if (check.ok && check.rate !== undefined) {
        return {
          usdToPkrRate: check.rate,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        };
      }
    }
  } catch {
    // Fallback cleanly if localStorage is unavailable or malformed
  }
  return {
    usdToPkrRate: DEFAULT_USD_TO_PKR_RATE,
    updatedAt: '',
  };
}

/** Return the currently active USD-to-PKR exchange rate (defaults to 278). */
export function getStoredUsdToPkrRate(): number {
  return getExchangeRateConfig().usdToPkrRate;
}

/** Persist a new USD-to-PKR exchange rate in localStorage (independent per browser profile). */
export function saveUsdToPkrRate(input: number | string): {
  ok: boolean;
  rate?: number;
  config?: ExchangeRateConfig;
  error?: string;
} {
  const check = validateExchangeRate(input);
  if (!check.ok || check.rate === undefined) {
    return {ok: false, error: check.error};
  }
  const config: ExchangeRateConfig = {
    usdToPkrRate: check.rate,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(EXCHANGE_RATE_STORAGE_KEY, JSON.stringify(config));
    return {ok: true, rate: config.usdToPkrRate, config};
  } catch {
    return {
      ok: false,
      error: 'Could not save exchange rate to browser local storage.',
    };
  }
}

/**
 * Convert a USD amount to whole PKR (rounded to nearest rupee).
 * Uses the provided explicit rate, or the currently saved active rate when omitted.
 */
export function convertUsdToPkr(usdAmount: number, rate?: number): number {
  if (!Number.isFinite(usdAmount)) return 0;
  const effectiveRate =
    typeof rate === 'number' && Number.isFinite(rate) && rate > 0
      ? rate
      : getStoredUsdToPkrRate();
  return Math.round(usdAmount * effectiveRate);
}

/**
 * Convert a small per-unit USD rate (e.g. per Wp, per meter, or per kWh tariff)
 * to PKR while preserving up to 2 decimal places so large system totals remain accurate.
 * Uses the provided explicit rate, or the currently saved active rate when omitted.
 */
export function convertUsdRateToPkr(usdRate: number, rate?: number): number {
  if (!Number.isFinite(usdRate)) return 0;
  const effectiveRate =
    typeof rate === 'number' && Number.isFinite(rate) && rate > 0
      ? rate
      : getStoredUsdToPkrRate();
  return Math.round(usdRate * effectiveRate * 100) / 100;
}

/**
 * Format a PKR total or whole-unit price cleanly, e.g. `Rs. 1,250,000`
 * with standard comma separators and zero unnecessary decimal places.
 */
export function formatPkr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safe).toLocaleString('en-US', {maximumFractionDigits: 0});
  return safe < 0 ? `-${CURRENCY_SYMBOL} ${abs}` : `${CURRENCY_SYMBOL} ${abs}`;
}

/**
 * Format a PKR unit price or tariff rate without unnecessary trailing zeros.
 * - Whole values and values >= 100 are displayed with 0 decimals (e.g. `Rs. 32,804`).
 * - Small fractional unit rates < 100 (e.g. `12.51` per Wp or `33.36` per kWh)
 *   retain up to 2 decimals only when non-zero (e.g. `Rs. 12.51`, `Rs. 35`).
 */
export function formatPkrUnit(amount: number): string {
  if (!Number.isFinite(amount)) return `${CURRENCY_SYMBOL} 0`;
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 100 || Math.abs(abs - Math.round(abs)) < 0.005) {
    return `${sign}${CURRENCY_SYMBOL} ${Math.round(abs).toLocaleString('en-US', {
      maximumFractionDigits: 0,
    })}`;
  }
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${sign}${CURRENCY_SYMBOL} ${formatted}`;
}
