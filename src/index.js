import fs from 'fs';
import { parseRuntimeConfig } from './config.js';
import { generatePost } from './services/generator.js';
import { uploadCardToGitHub } from './services/githubUpload.js';
import { loadHistory, saveHistory } from './services/history.js';
import { publishToFacebook, publishToInstagram, publishToLinkedIn } from './services/publishers.js';
import { renderWebomizeCard } from './services/renderer.js';
import { fetchLiveTrends } from './services/trends.js';
import { logger } from './utils/logger.js';

function writeGitHubSummary({ config, post, renderResult, results, publicUrl }) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;

  const rows = results.map(
    (r) => `| ${r.platform} | ${r.status} | ${r.detail || '-'} |`
  );

  const markdown = [
    `## Webomize Daily Auto Post (${config.dryRun ? 'DRY RUN' : 'LIVE'})`,
    '',
    `- **Topic:** ${post.topic}`,
    `- **Layout:** ${post.layout_concept}`,
    `- **Badge:** \`${post.badge}\``,
    `- **Model:** \`${post.model}\``,
    `- **Auto-Scale:** ${Math.round(renderResult.scaleApplied * 100)}%`,
    publicUrl ? `- **Hosted Image:** ${publicUrl}` : `- **Local Image:** \`${renderResult.fileName}\``,
    '',
    '| Platform | Status | Detail |',
    '| --- | --- | --- |',
    ...(rows.length ? rows : ['| All | dry-run | Skipped publishing |']),
    '',
    '### LinkedIn Copy',
    '',
    post.linkedin_post,
    '',
    '### Meta (IG/FB) Caption',
    '',
    post.meta_caption,
    ''
  ].join('\n');

  fs.appendFileSync(summaryPath, markdown);
}

async function run() {
  const config = parseRuntimeConfig();
  logger.info(`Starting Webomize Auto-Poster (mode=${config.dryRun ? 'dry-run' : 'live'})`);

  const { topics: pastTopics, layouts: pastLayouts } = loadHistory();
  const liveTrends = await fetchLiveTrends();
  logger.info(`Loaded ${pastTopics.length} past topics and ${pastLayouts.length} past layouts.`);

  const post = await generatePost({
    liveTrends,
    pastTopics,
    pastLayouts,
    forcedTopic: config.forcedTopic
  });
  logger.info(`Topic: "${post.topic}" | Layout: "${post.layout_concept}"`);

  const renderResult = await renderWebomizeCard(post);
  logger.success(`Rendered card saved to latest-post.jpg and ${renderResult.fileName}`);

  if (config.dryRun) {
    logger.info('Dry-run active: skipping GitHub upload, social publishing, and history mutation.');
    console.log('\n--- LINKEDIN POST ---\n' + post.linkedin_post);
    console.log('\n--- META CAPTION ---\n' + post.meta_caption + '\n');
    writeGitHubSummary({ config, post, renderResult, results: [], publicUrl: null });
    return;
  }

  let publicUrl = null;
  const tasks = [];

  if (config.skipFacebook) {
    tasks.push({ platform: 'facebook', run: async () => ({ platform: 'facebook', status: 'skipped', reason: '--skip-fb' }) });
  } else {
    tasks.push({
      platform: 'facebook',
      run: () => publishToFacebook(renderResult.buffer, post.meta_caption, { apiVersion: config.metaApiVersion })
    });
  }

  if (config.skipInstagram) {
    tasks.push({ platform: 'instagram', run: async () => ({ platform: 'instagram', status: 'skipped', reason: '--skip-ig' }) });
  } else if (!process.env.IG_USER_ID || !process.env.META_ACCESS_TOKEN) {
    tasks.push({ platform: 'instagram', run: () => publishToInstagram(null, post.meta_caption, { apiVersion: config.metaApiVersion }) });
  } else {
    tasks.push({
      platform: 'instagram',
      run: async () => {
        const uploaded = await uploadCardToGitHub({
          buffer: renderResult.buffer,
          fileName: renderResult.fileName,
          repo: config.githubRepo,
          branch: config.githubMediaBranch
        });
        publicUrl = uploaded.publicUrl;
        logger.info(`Uploaded IG image to ${uploaded.branch} branch: ${publicUrl}`);
        return publishToInstagram(publicUrl, post.meta_caption, { apiVersion: config.metaApiVersion });
      }
    });
  }

  if (config.skipLinkedIn) {
    tasks.push({ platform: 'linkedin', run: async () => ({ platform: 'linkedin', status: 'skipped', reason: '--skip-li' }) });
  } else {
    tasks.push({
      platform: 'linkedin',
      run: () => publishToLinkedIn(renderResult.buffer, post.linkedin_post)
    });
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.run()));
  const summaryRows = [];
  let publishedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < settled.length; i++) {
    const platform = tasks[i].platform;
    const outcome = settled[i];

    if (outcome.status === 'fulfilled') {
      const val = outcome.value;
      if (val.status === 'published') publishedCount++;
      summaryRows.push({
        platform,
        status: val.status,
        detail: val.id ? `id=${val.id}` : val.reason || ''
      });
    } else {
      failedCount++;
      const errMsg = outcome.reason?.message || String(outcome.reason);
      logger.error(`${platform} failed: ${errMsg}`);
      summaryRows.push({
        platform,
        status: 'failed',
        detail: errMsg
      });
    }
  }

  if (publishedCount > 0) {
    saveHistory(post.topic, post.layout_concept);
    logger.success(`Recorded topic and layout in history (published=${publishedCount}, failed=${failedCount}).`);
  } else {
    logger.warn('No platforms published successfully; topics.json and layouts.json were not modified.');
  }

  writeGitHubSummary({ config, post, renderResult, results: summaryRows, publicUrl });

  if (failedCount > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  logger.error(`Fatal error: ${err.stack || err.message}`);
  process.exit(1);
});
