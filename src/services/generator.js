import {
  BANNED_TERMS,
  CONTENT_PILLARS,
  GROQ_CONFIG,
  LAYOUT_ARCHETYPES
} from '../config.js';
import { fetchWithRetry } from '../utils/http.js';
import { logger } from '../utils/logger.js';
import { checkTopicNovelty } from './history.js';

export function stripThinkBlocks(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export function stripCodeFences(text) {
  return String(text || '')
    .replace(/^```(?:html|xml|css)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();
}

export function extractTag(text, tag) {
  const cleaned = stripThinkBlocks(text);
  const match = cleaned.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  return stripCodeFences(match[1]);
}

/**
 * Sanitize LLM-generated HTML snippet so it cannot break the outer canvas,
 * inject scripts, or trigger external network fetches inside Puppeteer.
 * @param {string} rawHtml
 * @returns {string}
 */
export function sanitizeCardHtml(rawHtml) {
  let html = stripCodeFences(rawHtml);

  // Strip accidental full-document wrappers if the model emitted them
  html = html
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\/?(?:html|head|body)[^>]*>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Prevent LLM <style> rules targeting `body` or `*` from overriding canvas sizing
  html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css, close) => {
    const safeCss = css
      .replace(/(^|[},;\s])body(?=\s*[,{])/gi, '$1.wb-stage-root')
      .replace(/@import\s+[^;]+;/gi, '')
      .replace(/url\((['"]?)https?:\/\/[^)]+\1\)/gi, 'none');
    return `${open}${safeCss}${close}`;
  });

  // Remove external http(s) asset references
  html = html.replace(/(src|href)\s*=\s*(["'])https?:\/\/[^"']*\2/gi, '$1=$2$2');

  // Remove placeholder tokens if the model included them
  html = html.replaceAll('{{HEADER}}', '').replaceAll('{{FOOTER}}', '');

  return html.trim();
}

export function findBannedTerms(text) {
  const lower = String(text || '').toLowerCase();
  return BANNED_TERMS.filter((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(lower);
  });
}

function pickPillarAndLayout(pastTopics, pastLayouts) {
  const pillar = CONTENT_PILLARS[pastTopics.length % CONTENT_PILLARS.length];
  const recentLayoutsLower = pastLayouts.slice(-5).map((l) => l.toLowerCase());
  const suggestedLayout =
    LAYOUT_ARCHETYPES.find((arch) => !recentLayoutsLower.some((r) => r.includes(arch.split(' ')[0].toLowerCase()))) ||
    LAYOUT_ARCHETYPES[pastLayouts.length % LAYOUT_ARCHETYPES.length];
  return { pillar, suggestedLayout };
}

export function buildPrompt({ liveTrends, pastTopics, pastLayouts, forcedTopic = '' }) {
  const { pillar, suggestedLayout } = pickPillarAndLayout(pastTopics, pastLayouts);
  const topicInstruction = forcedTopic
    ? `1. Use this EXACT topic angle: "${forcedTopic}". Frame it for business owners, startup founders, and digital agency owners looking for a software or AI partner.`
    : `1. Pick ONE high-value, timely topic inspired by the live trends and anchored in today's focus pillar ("${pillar}") that attracts **business owners, startup founders, and digital agency owners** looking for a software or AI partner. It MUST be clearly distinct from all previously posted topics.`;

  return `You are Muneeb, Founder & Principal Product Designer at Webomize — a full-stack web development (MERN, Next.js, WordPress), AI chatbot/automation, and white-label software engineering agency.

LIVE TRENDING BUSINESS & TECH SIGNALS:
---
${liveTrends}
---

PREVIOUSLY POSTED TOPICS (NEVER REPEAT OR PARAPHRASE):
${JSON.stringify(pastTopics.slice(-60))}

PREVIOUSLY USED VISUAL LAYOUT CONCEPTS (DO NOT REPEAT THESE STRUCTURES):
${JSON.stringify(pastLayouts.slice(-15))}

SUGGESTED VISUAL DIRECTION FOR TODAY:
${suggestedLayout}

TASK:
${topicInstruction}
2. Invent a **completely fresh, bespoke visual card design** (HTML/CSS inside a 1080x1080 dark canvas) tailored specifically to explain that topic visually — e.g. an executive memo card, an ROI benchmark bar chart, a 2-column decision matrix, an architectural system diagram with SVG connectors, a bold typographic quote/stat poster, a terminal/workflow preview, or a checklist scorecard. NEVER default to a generic 3-item vertical list!

STRICT DESIGN & COPY RULES:
- **Brand Identity:** Dark midnight navy (#060B19) background, Electric Royal Blue (#2563EB), Cyan (#38BDF8), Slate (#0F172A / #1E293B), and crisp White (#F8FAFC).
- **Fit Inside 680px Height:** Keep your middle custom visual container compact (max-height 680px) so nothing overflows 1080x1080. Do NOT include header, footer, <html>, <body>, or <script> tags — only the middle visual section + <style>. Do NOT write CSS rules for \`body\`.
- **Buyer-Focused Language:** Zero developer textbook jargon (ban: hydration, TTFB, LCP, boilerplate, paradigm, synergy). Focus on revenue, lead conversion, operational speed, payroll savings, and AI leverage.
- **Zero Hype:** Ban "game-changer", "skyrocket", "unlock", "crush it", "elevate", "crowded market".
- **Caption vs. Card:** Do NOT repeat the card's exact text in the caption. Write clean paragraphs separated by blank lines.

Output using ONLY these exact tags (no markdown code fences, no <think> blocks):

<TOPIC>Short 4-6 word unique topic title</TOPIC>
<LAYOUT>3-5 word name of the unique visual layout you invented</LAYOUT>
<BADGE>2-3 WORD UPPERCASE CATEGORY TAG</BADGE>
<PRO_TIP>One sharp 9-12 word founder insight for the bottom bar</PRO_TIP>
<HTML>
Complete valid HTML + <style> block for the middle visual section. Use clean modern CSS flexbox/grid/SVG, large readable fonts (22px-56px), high contrast, and zero external images or fonts.
</HTML>
<LINKEDIN>
140-180 word executive B2B post with clean blank lines between paragraphs: 1 scroll-stopping business observation, 3 tactical takeaways using '—', and a calm closing inviting founders/agencies to message Webomize. End with 3 hashtags.
</LINKEDIN>
<META>
65-85 word crisp caption for Instagram & Facebook with clean blank lines between paragraphs: 1 sharp hook about a real business bottleneck, 2-3 lines on how custom web/AI engineering solves it, and a direct CTA to DM Webomize. End with 4 hashtags.
</META>`;
}

export function parseAndValidatePost(rawText, pastTopics, { allowDuplicateTopic = false } = {}) {
  const topic = extractTag(rawText, 'TOPIC').replace(/\s+/g, ' ').trim();
  const layout_concept = (extractTag(rawText, 'LAYOUT') || 'Custom Executive Card').replace(/\s+/g, ' ').trim();
  const badge = (extractTag(rawText, 'BADGE') || 'WEBOMIZE INSIGHT').replace(/\s+/g, ' ').trim().toUpperCase();
  const pro_tip = (extractTag(rawText, 'PRO_TIP') || 'Engineering growth systems for modern agencies and founders.').replace(/\s+/g, ' ').trim();
  const card_inner_html = sanitizeCardHtml(extractTag(rawText, 'HTML'));
  const linkedin_post = extractTag(rawText, 'LINKEDIN').trim();
  const meta_caption = extractTag(rawText, 'META').trim();

  const missing = [];
  if (!topic) missing.push('TOPIC');
  if (!card_inner_html) missing.push('HTML');
  if (!linkedin_post) missing.push('LINKEDIN');
  if (!meta_caption) missing.push('META');

  if (missing.length > 0) {
    return { valid: false, reason: `Missing required tags: ${missing.join(', ')}` };
  }

  if (linkedin_post.length < 120) {
    return { valid: false, reason: `LINKEDIN post too short (${linkedin_post.length} chars)` };
  }

  if (meta_caption.length < 60) {
    return { valid: false, reason: `META caption too short (${meta_caption.length} chars)` };
  }

  if (!allowDuplicateTopic) {
    const novelty = checkTopicNovelty(topic, pastTopics);
    if (novelty.isDuplicate) {
      return {
        valid: false,
        reason: `Topic "${topic}" is too similar to "${novelty.matchedTopic}" (score=${novelty.score.toFixed(2)})`
      };
    }
  }

  const bannedInCopy = [
    ...findBannedTerms(linkedin_post),
    ...findBannedTerms(meta_caption),
    ...findBannedTerms(pro_tip)
  ];
  if (bannedInCopy.length > 0) {
    return {
      valid: false,
      reason: `Copy used banned term(s): ${[...new Set(bannedInCopy)].join(', ')}`
    };
  }

  return {
    valid: true,
    post: {
      topic,
      layout_concept,
      badge,
      pro_tip,
      card_inner_html,
      linkedin_post,
      meta_caption
    }
  };
}

async function getCandidateModels(apiKey) {
  const { response, data } = await fetchWithRetry(
    `${GROQ_CONFIG.baseUrl}/models`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
    { timeoutMs: 12000, retries: 1, label: 'Groq /models' }
  );

  if (!response.ok) {
    const errMsg = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Failed to fetch Groq models: ${errMsg}`);
  }

  const availableIds = (data?.data || []).map((m) => m.id);
  const availableSet = new Set(availableIds);

  const ordered = [
    ...GROQ_CONFIG.preferredModels,
    ...availableIds.filter((id) => !GROQ_CONFIG.blockedKeywords.some((k) => id.toLowerCase().includes(k)))
  ];

  return [...new Set(ordered)].filter((id) => availableSet.has(id));
}

/**
 * Generate a complete social post + bespoke HTML card using Groq.
 * @param {{ liveTrends: string, pastTopics: string[], pastLayouts: string[], forcedTopic?: string }} params
 */
export async function generatePost({ liveTrends, pastTopics, pastLayouts, forcedTopic = '' }) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GROQ_API_KEY environment variable.');
  }

  const candidateModels = await getCandidateModels(apiKey);
  if (candidateModels.length === 0) {
    throw new Error('No eligible Groq chat models returned by /models API.');
  }

  const prompt = buildPrompt({ liveTrends, pastTopics, pastLayouts, forcedTopic });
  const failures = [];

  for (const model of candidateModels) {
    try {
      logger.info(`Requesting post generation from Groq model: ${model}`);
      const { response, data } = await fetchWithRetry(
        `${GROQ_CONFIG.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: GROQ_CONFIG.temperature,
            max_tokens: GROQ_CONFIG.maxTokens
          })
        },
        { timeoutMs: 45000, retries: 1, label: `Groq (${model})` }
      );

      if (!response.ok) {
        const msg = data?.error?.message || `HTTP ${response.status}`;
        failures.push(`${model}: ${msg}`);
        logger.warn(`Groq model ${model} returned error: ${msg}`);
        continue;
      }

      const rawText = data?.choices?.[0]?.message?.content || '';
      const validation = parseAndValidatePost(rawText, pastTopics, {
        allowDuplicateTopic: Boolean(forcedTopic)
      });

      if (validation.valid) {
        logger.success(`Generated valid post using model ${model}`);
        return { ...validation.post, model };
      }

      failures.push(`${model}: ${validation.reason}`);
      logger.warn(`Model ${model} rejected: ${validation.reason}`);
    } catch (err) {
      failures.push(`${model}: ${err.message}`);
      logger.warn(`Model ${model} threw error: ${err.message}`);
    }
  }

  throw new Error(`All Groq models failed validation. Reasons:\n- ${failures.join('\n- ')}`);
}
