import { fetchWithRetry } from '../utils/http.js';
import { logger } from '../utils/logger.js';

const FALLBACK_TRENDS = [
  '[Business/AI] AI voice & WhatsApp lead qualification agents for B2B service firms',
  '[Startup/Tech] Custom SaaS MVP engineering vs. brittle no-code stacks',
  '[Agency Ops] White-label engineering pods for scaling digital agencies',
  '[Growth] AI search visibility (AEO) and conversion-focused web engineering',
  '[Automation] Automated client onboarding, CRM sync, and invoicing pipelines'
].join('\n');

export function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchGoogleNewsTrends() {
  const url =
    'https://news.google.com/rss/search?q=AI+automation+OR+SaaS+OR+software+agency+OR+web+development+business&hl=en-US&gl=US&ceid=US:en';
  const { response, data } = await fetchWithRetry(url, {}, { timeoutMs: 8000, retries: 1, label: 'Google News RSS' });
  if (!response.ok || typeof data !== 'string') return [];

  return [...data.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/g)]
    .map((m) => decodeHtmlEntities(m[1] || m[2] || ''))
    .filter((title) => title && !title.includes('Google News'))
    .slice(0, 7)
    .map((title) => `[Business/AI News] ${title}`);
}

async function fetchHackerNewsTrends() {
  const { response, data: ids } = await fetchWithRetry(
    'https://hacker-news.firebaseio.com/v0/topstories.json',
    {},
    { timeoutMs: 8000, retries: 1, label: 'Hacker News Top Stories' }
  );
  if (!response.ok || !Array.isArray(ids)) return [];

  const settled = await Promise.allSettled(
    ids.slice(0, 6).map((id) =>
      fetchWithRetry(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {}, { timeoutMs: 5000, retries: 0, label: `HN #${id}` })
    )
  );

  return settled
    .filter((r) => r.status === 'fulfilled' && r.value.response.ok && r.value.data?.title)
    .map((r) => `[Startup/Tech] ${decodeHtmlEntities(r.value.data.title)}`);
}

async function fetchDevToTrends() {
  const { response, data: articles } = await fetchWithRetry(
    'https://dev.to/api/articles?top=1&per_page=5',
    {},
    { timeoutMs: 8000, retries: 1, label: 'Dev.to Top Articles' }
  );
  if (!response.ok || !Array.isArray(articles)) return [];

  return articles
    .filter((a) => a?.title)
    .map((a) => `[Engineering] ${decodeHtmlEntities(a.title)}`);
}

/**
 * Fetch trending business, AI, and engineering signals concurrently.
 * @returns {Promise<string>}
 */
export async function fetchLiveTrends() {
  const results = await Promise.allSettled([
    fetchGoogleNewsTrends(),
    fetchHackerNewsTrends(),
    fetchDevToTrends()
  ]);

  const trends = [];
  const seen = new Set();

  for (const [idx, result] of results.entries()) {
    if (result.status === 'rejected') {
      logger.warn(`Trend source #${idx + 1} skipped: ${result.reason?.message || result.reason}`);
      continue;
    }
    for (const item of result.value) {
      const normalized = item.toLowerCase();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        trends.push(item);
      }
    }
  }

  return trends.length > 0 ? trends.slice(0, 15).join('\n') : FALLBACK_TRENDS;
}
