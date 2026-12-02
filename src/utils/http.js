import { logger } from './logger.js';

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safely parse an HTTP Response body as JSON when possible, falling back to text.
 * Handles empty 201/204 responses without throwing Unexpected end of JSON input.
 * @param {Response} res
 * @returns {Promise<any>}
 */
export async function parseResponseBody(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Perform fetch with request timeout and exponential backoff retries for transient errors.
 * @param {string} url
 * @param {RequestInit} [options]
 * @param {{ timeoutMs?: number, retries?: number, baseDelayMs?: number, label?: string }} [cfg]
 * @returns {Promise<{ response: Response, data: any }>}
 */
export async function fetchWithRetry(url, options = {}, cfg = {}) {
  const {
    timeoutMs = 15000,
    retries = 2,
    baseDelayMs = 1000,
    label = url
  } = cfg;

  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: options.signal ?? AbortSignal.timeout(timeoutMs)
      });
      const data = await parseResponseBody(response);

      if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt === retries) {
        return { response, data };
      }

      const retryAfterSec = Number(response.headers.get('retry-after'));
      const delay = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? retryAfterSec * 1000
        : baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 250);

      logger.warn(`Transient HTTP ${response.status} from ${label}; retrying in ${delay}ms (attempt ${attempt + 1}/${retries})`);
      await sleep(delay);
    } catch (err) {
      lastError = err;
      if (attempt === retries) break;
      const delay = baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      logger.warn(`Request error on ${label}: ${err.message}; retrying in ${delay}ms (attempt ${attempt + 1}/${retries})`);
      await sleep(delay);
    }
  }

  throw lastError || new Error(`Request failed for ${label}`);
}
