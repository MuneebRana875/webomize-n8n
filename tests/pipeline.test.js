import assert from 'node:assert/strict';
import test from 'node:test';

import { parseRuntimeConfig } from '../src/config.js';
import {
  extractTag,
  parseAndValidatePost,
  sanitizeCardHtml
} from '../src/services/generator.js';
import { checkTopicNovelty } from '../src/services/history.js';
import { resolveLinkedInAuthorUrn } from '../src/services/publishers.js';
import {
  buildCardDocument,
  escapeHtml,
  renderWebomizeCard
} from '../src/services/renderer.js';
import { decodeHtmlEntities } from '../src/services/trends.js';
import { parseResponseBody } from '../src/utils/http.js';
import { redactSecrets } from '../src/utils/logger.js';

test('parseRuntimeConfig parses CLI flags and env vars', () => {
  const cfg = parseRuntimeConfig(
    ['--dry-run', '--skip-ig', '--topic=AI Voice Qualification'],
    { GITHUB_REPOSITORY: 'org/repo', GITHUB_MEDIA_BRANCH: 'assets' }
  );
  assert.equal(cfg.dryRun, true);
  assert.equal(cfg.skipInstagram, true);
  assert.equal(cfg.skipFacebook, false);
  assert.equal(cfg.forcedTopic, 'AI Voice Qualification');
  assert.equal(cfg.githubRepo, 'org/repo');
  assert.equal(cfg.githubMediaBranch, 'assets');

  const envCfg = parseRuntimeConfig([], { DRY_RUN: 'true', FORCED_TOPIC: 'Agency Margin Pods' });
  assert.equal(envCfg.dryRun, true);
  assert.equal(envCfg.forcedTopic, 'Agency Margin Pods');
});

test('decodeHtmlEntities decodes XML entities cleanly', () => {
  assert.equal(
    decodeHtmlEntities('AI &amp; SaaS: Founders&#39; &quot;New&quot; Stack &lt;2026&gt;'),
    'AI & SaaS: Founders\' "New" Stack <2026>'
  );
});

test('checkTopicNovelty catches near-duplicate topics and allows fresh topics', () => {
  const past = [
    'AI Automation Security Protocols',
    'Speed Wins: Optimize Core Vitals'
  ];

  const dup = checkTopicNovelty('AI Automation Security Benchmarks', past);
  assert.equal(dup.isDuplicate, true);
  assert.equal(dup.matchedTopic, 'AI Automation Security Protocols');

  const fresh = checkTopicNovelty('WhatsApp Lead Qualification ROI', past);
  assert.equal(fresh.isDuplicate, false);
});

test('sanitizeCardHtml strips scripts, inline handlers, external URLs, and body selector', () => {
  const dirty = `\`\`\`html
  <style>body { background: red; } .box { background: url('https://evil.com/bg.png'); }</style>
  <div onclick="alert(1)"><img src="https://evil.com/x.png" /><script>alert(2)</script>Hello</div>
  {{HEADER}}
  \`\`\``;

  const clean = sanitizeCardHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('https://evil.com'), false);
  assert.equal(clean.includes('{{HEADER}}'), false);
  assert.equal(clean.includes('.wb-stage-root { background: red; }'), true);
});

test('extractTag strips <think> blocks and markdown fences', () => {
  const raw = `<think>Internal reasoning here</think>
<TOPIC>Automated Client Onboarding Flow</TOPIC>
<HTML>\`\`\`html\n<div>Card</div>\n\`\`\`</HTML>`;

  assert.equal(extractTag(raw, 'TOPIC'), 'Automated Client Onboarding Flow');
  assert.equal(extractTag(raw, 'HTML'), '<div>Card</div>');
});

test('parseAndValidatePost enforces required tags, novelty, and banned terms', () => {
  const validRaw = `
<TOPIC>WhatsApp Lead Qualification ROI</TOPIC>
<LAYOUT>2-Column Operational Delta Grid</LAYOUT>
<BADGE>AI OPERATIONS</BADGE>
<PRO_TIP>Faster response times convert twice as many inbound leads.</PRO_TIP>
<HTML><div style="padding:24px;"><h2>Lead Speed</h2></div></HTML>
<LINKEDIN>Most B2B teams lose warm leads before a sales rep even opens the CRM.

— Respond under 60 seconds with automated WhatsApp triage.
— Qualify budget and timeline before booking calendar slots.
— Sync structured lead summaries directly into HubSpot or Pipedrive.

Message Webomize to audit your inbound response workflow.

#B2BAutomation #AIChatbots #SaaSGrowth</LINKEDIN>
<META>Slow lead follow-up quietly drains ad spend every week.

Custom WhatsApp AI agents qualify prospects in seconds and book qualified calls directly on your calendar.

DM Webomize to see a live workflow demo.

#Webomize #AIAutomation #LeadGen #SaaS</META>`;

  const ok = parseAndValidatePost(validRaw, ['AI Automation Security Protocols']);
  assert.equal(ok.valid, true);
  assert.equal(ok.post.topic, 'WhatsApp Lead Qualification ROI');

  const missingLinkedin = parseAndValidatePost(
    validRaw.replace(/<LINKEDIN>[\s\S]*<\/LINKEDIN>/, ''),
    []
  );
  assert.equal(missingLinkedin.valid, false);
  assert.match(missingLinkedin.reason, /LINKEDIN/);

  const banned = parseAndValidatePost(
    validRaw.replace('quietly drains', 'will skyrocket'),
    []
  );
  assert.equal(banned.valid, false);
  assert.match(banned.reason, /skyrocket/);
});

test('escapeHtml and buildCardDocument safely escape badge and pro_tip', () => {
  assert.equal(escapeHtml('A & B <C>'), 'A &amp; B &lt;C&gt;');
  const doc = buildCardDocument(
    {
      badge: 'AI & OPS',
      pro_tip: 'Speed > complexity for B2B buyers.',
      card_inner_html: '<div>Content</div>'
    },
    '<div>W</div>'
  );
  assert.equal(doc.includes('AI &amp; OPS'), true);
  assert.equal(doc.includes('Speed &gt; complexity for B2B buyers.'), true);
});

test('resolveLinkedInAuthorUrn supports organization URNs, person URNs, numeric IDs, and userinfo fallback', async () => {
  assert.equal(
    await resolveLinkedInAuthorUrn('urn:li:organization:123456', 'tok'),
    'urn:li:organization:123456'
  );
  assert.equal(
    await resolveLinkedInAuthorUrn('urn:li:person:abc999', 'tok'),
    'urn:li:person:abc999'
  );
  assert.equal(
    await resolveLinkedInAuthorUrn('98765432', 'tok'),
    'urn:li:organization:98765432'
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ sub: 'user_xyz' }), { status: 200 });
  try {
    assert.equal(await resolveLinkedInAuthorUrn('', 'tok'), 'urn:li:person:user_xyz');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('parseResponseBody handles empty 201 bodies and JSON payloads', async () => {
  const emptyRes = new Response('', { status: 201 });
  assert.equal(await parseResponseBody(emptyRes), null);

  const jsonRes = new Response(JSON.stringify({ id: '123' }), { status: 201 });
  assert.deepEqual(await parseResponseBody(jsonRes), { id: '123' });
});

test('redactSecrets masks environment tokens and Authorization headers', () => {
  const prev = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'gsk_secret_test_123456';
  try {
    const out = redactSecrets('Failed with key gsk_secret_test_123456 and access_token=abc999');
    assert.equal(out.includes('gsk_secret_test_123456'), false);
    assert.equal(out.includes('abc999'), false);
    assert.equal(out.includes('[REDACTED:GROQ_API_KEY]'), true);
  } finally {
    if (prev === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prev;
  }
});

test('renderWebomizeCard renders valid 1080x1080 JPEG and auto-scales oversized content', async () => {
  const oversized = await renderWebomizeCard(
    {
      badge: 'ARCHITECTURE',
      pro_tip: 'Clean engineering compounds conversion rates.',
      card_inner_html: '<div style="height: 1100px; background: #1E293B; border-radius: 16px; padding: 32px;"><h1>Tall Card</h1></div>'
    },
    { writeFiles: false }
  );

  assert.equal(Buffer.isBuffer(oversized.buffer), true);
  // JPEG magic bytes FF D8 FF
  assert.equal(oversized.buffer[0], 0xff);
  assert.equal(oversized.buffer[1], 0xd8);
  assert.equal(oversized.buffer[2], 0xff);
  assert.ok(oversized.scaleApplied < 1, `Expected scaleApplied < 1, got ${oversized.scaleApplied}`);
});
