import path from 'path';

export const ROOT_DIR = process.cwd();

export const PATHS = {
  topics: path.join(ROOT_DIR, 'topics.json'),
  layouts: path.join(ROOT_DIR, 'layouts.json'),
  logo: path.join(ROOT_DIR, 'logo.png'),
  latestPostImage: path.join(ROOT_DIR, 'latest-post.jpg'),
  latestPostMeta: path.join(ROOT_DIR, 'latest-post.json'),
  postsDir: path.join(ROOT_DIR, 'posts')
};

export const GROQ_CONFIG = {
  baseUrl: 'https://api.groq.com/openai/v1',
  blockedKeywords: ['whisper', 'guard', 'orpheus', 'tts', 'safeguard', 'allam', 'gpt-oss'],
  preferredModels: [
    'llama-3.3-70b-versatile',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'qwen/qwen3-32b',
    'llama-3.1-8b-instant'
  ],
  temperature: 0.85,
  maxTokens: 3200
};

export const CONTENT_PILLARS = [
  'AI Support & WhatsApp/Voice Lead Qualification Agents',
  'High-Converting Custom Web & SaaS Architecture',
  'White-Label Software Engineering & Margin Scaling for Agencies',
  'Automated Client Onboarding, CRM Sync & Back-Office Ops',
  'AI Search Visibility (AEO) & Technical Conversion Leverage',
  'MVP Speed-to-Market & Legacy System Modernization'
];

export const BANNED_TERMS = [
  'game-changer',
  'game changer',
  'skyrocket',
  'unlock',
  'crush it',
  'elevate',
  'crowded market',
  'hydration',
  'ttfb',
  'lcp',
  'boilerplate',
  'paradigm',
  'synergy'
];

export const LAYOUT_ARCHETYPES = [
  'Executive Memo Card with Highlighted Metric Callout',
  '2-Column Before vs. After Operational Comparison Grid',
  'ROI Benchmark Horizontal Bar Chart with Delta Badges',
  'Architectural Flow Diagram with Connected SVG Nodes',
  'Bold Typographic Stat Poster with 3 Supporting Proof Chips',
  'Interactive Terminal / Automation Webhook Log Preview',
  'Decision Matrix Quadrant or Readiness Scorecard'
];

export const CARD_DIMENSIONS = {
  width: 1080,
  height: 1080,
  maxStageHeight: 685,
  jpegQuality: 95
};

/**
 * Parse CLI arguments and environment variables into runtime options.
 * @param {string[]} argv
 * @param {NodeJS.ProcessEnv} env
 */
export function parseRuntimeConfig(argv = process.argv.slice(2), env = process.env) {
  const args = new Set(argv);
  const topicArg = argv.find((a) => a.startsWith('--topic='));

  const dryRun =
    args.has('--dry-run') ||
    String(env.DRY_RUN || '').toLowerCase() === 'true' ||
    String(env.DRY_RUN || '') === '1';

  return {
    dryRun,
    forcedTopic: topicArg ? topicArg.slice('--topic='.length).trim() : String(env.FORCED_TOPIC || '').trim(),
    skipFacebook: args.has('--skip-fb'),
    skipInstagram: args.has('--skip-ig'),
    skipLinkedIn: args.has('--skip-li'),
    githubRepo: env.GITHUB_REPOSITORY || 'MuneebRana875/webomize-n8n',
    githubMediaBranch: env.GITHUB_MEDIA_BRANCH || 'media',
    metaApiVersion: env.META_API_VERSION || 'v21.0'
  };
}
