import fs from 'fs';
import { PATHS } from '../config.js';
import { logger } from '../utils/logger.js';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'with',
  'by', 'your', 'our', 'how', 'why', 'what', 'vs', 'blueprint', 'strategy',
  'protocol', 'protocols', 'benchmark', 'benchmarks', 'guide', 'system', 'systems'
]);

export function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch (err) {
    logger.warn(`Failed to parse ${filePath}, starting with empty array: ${err.message}`);
    return [];
  }
}

export function writeJsonArray(filePath, items, maxItems = 200) {
  const deduped = [];
  const seen = new Set();
  for (const item of items) {
    const clean = String(item || '').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      deduped.push(clean);
    }
  }
  const trimmed = deduped.slice(-maxItems);
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2) + '\n');
  return trimmed;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

/**
 * Compute Jaccard similarity between two topic strings on meaningful content words.
 */
export function topicSimilarity(a, b) {
  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Check if a candidate topic is too close to any recently posted topic.
 * @param {string} candidate
 * @param {string[]} pastTopics
 * @param {number} [threshold=0.5]
 * @returns {{ isDuplicate: boolean, matchedTopic: string | null, score: number }}
 */
export function checkTopicNovelty(candidate, pastTopics, threshold = 0.5) {
  const recent = pastTopics.slice(-25);
  let maxScore = 0;
  let matchedTopic = null;

  for (const prev of recent) {
    if (prev.trim().toLowerCase() === candidate.trim().toLowerCase()) {
      return { isDuplicate: true, matchedTopic: prev, score: 1 };
    }
    const score = topicSimilarity(candidate, prev);
    if (score > maxScore) {
      maxScore = score;
      matchedTopic = prev;
    }
  }

  return {
    isDuplicate: maxScore >= threshold,
    matchedTopic: maxScore >= threshold ? matchedTopic : null,
    score: maxScore
  };
}

export function loadHistory() {
  return {
    topics: readJsonArray(PATHS.topics),
    layouts: readJsonArray(PATHS.layouts)
  };
}

export function saveHistory(topic, layoutConcept) {
  const topics = readJsonArray(PATHS.topics);
  const layouts = readJsonArray(PATHS.layouts);

  if (topic) topics.push(topic);
  if (layoutConcept) layouts.push(layoutConcept);

  writeJsonArray(PATHS.topics, topics, 250);
  writeJsonArray(PATHS.layouts, layouts, 100);
}
