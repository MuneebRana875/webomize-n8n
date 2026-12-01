import fs from 'fs';
import puppeteer from 'puppeteer';

const pastTopics = JSON.parse(fs.readFileSync('./topics.json', 'utf8'));
const pastLayouts = fs.existsSync('./layouts.json')
  ? JSON.parse(fs.readFileSync('./layouts.json', 'utf8'))
  : [];

// Live trending business, AI & IT topics fetch karna
async function fetchLiveTrends() {
  const trends = [];

  try {
    const rssRes = await fetch('https://news.google.com/rss/search?q=AI+automation+OR+SaaS+OR+software+agency+OR+web+development+business&hl=en-US&gl=US&ceid=US:en');
    const xml = await rssRes.text();
    const titles = [...xml.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/g)]
      .map(m => (m[1] || m[2] || '').trim())
      .filter(t => t && !t.includes('Google News'))
      .slice(0, 7);
    titles.forEach(t => trends.push(`[Business/AI News] ${t}`));
  } catch {
    console.log('Google News fetch skipped');
  }

  try {
    const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json');
    const ids = (await idsRes.json()).slice(0, 6);
    const stories = await Promise.all(
      ids.map(id => fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then(r => r.json()))
    );
    stories.forEach(s => { if (s?.title) trends.push(`[Startup/Tech] ${s.title}`); });
  } catch {
    console.log('HN fetch skipped');
  }

  try {
    const devRes = await fetch('https://dev.to/api/articles?top=1&per_page=5');
    const articles = await devRes.json();
    articles.forEach(a => { if (a?.title) trends.push(`[Engineering] ${a.title}`); });
  } catch {
    console.log('Dev.to fetch skipped');
  }

  return trends.length > 0
    ? trends.slice(0, 15).join('\n')
    : 'AI voice & WhatsApp agents, custom SaaS MVPs, white-label agency scaling, AI search visibility (AEO), automated client onboarding';
}
async function generatePost() {
    const liveTrends = await fetchLiveTrends();
    console.log('Fetched Live Trends:\n', liveTrends);
  
    const prompt = `You are Muneeb, Founder & Principal Product Designer at Webomize — a full-stack web development (MERN, Next.js, WordPress), AI chatbot/automation, and white-label software engineering agency.
  
  LIVE TRENDING BUSINESS & TECH SIGNALS:
  ---
  ${liveTrends}
  ---
  
  PREVIOUSLY POSTED TOPICS (NEVER REPEAT):
  ${JSON.stringify(pastTopics.slice(-60))}
  
  PREVIOUSLY USED VISUAL LAYOUT CONCEPTS (DO NOT REPEAT THESE STRUCTURES):
  ${JSON.stringify(pastLayouts.slice(-15))}
  
  TASK:
  1. Pick ONE high-value, timely topic inspired by the live trends that attracts **business owners, startup founders, and digital agency owners** looking for a software or AI partner.
  2. Invent a **completely fresh, bespoke visual card design** (HTML/CSS inside a 1080x1080 dark canvas) tailored specifically to explain that topic visually — e.g. an executive memo card, an ROI benchmark bar chart, a 2-column decision matrix, an architectural system diagram with SVG connectors, a bold typographic quote/stat poster, a terminal/workflow preview, or a checklist scorecard. NEVER default to a generic 3-item vertical list!
  
  STRICT DESIGN & COPY RULES:
  - **Brand Identity:** Dark midnight navy (#060B19) background, Electric Royal Blue (#2563EB), Cyan (#38BDF8), Slate (#0F172A / #1E293B), and crisp White (#F8FAFC).
  - **Fit Inside 680px Height:** Keep your middle custom visual container compact (max-height 680px) so nothing overflows 1080x1080. Do NOT include header or footer—only the middle visual section.
  - **Buyer-Focused Language:** Zero developer textbook jargon (ban: hydration, TTFB, LCP, boilerplate, paradigm, synergy). Focus on revenue, lead conversion, operational speed, payroll savings, and AI leverage.
  - **Zero Hype:** Ban "game-changer", "skyrocket", "unlock", "crush it", "elevate", "crowded market".
  - **Caption vs. Card:** Do NOT repeat the card's exact text in the caption. Write clean paragraphs separated by blank lines.
  
  Output using ONLY these exact tags (no markdown code fences):
  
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
  
    const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` }
    });
    const modelsData = await modelsRes.json();
    const availableIds = (modelsData.data || []).map(m => m.id);
  
    const blockedKeywords = ['whisper', 'guard', 'orpheus', 'tts', 'safeguard', 'allam', 'gpt-oss'];
    const preferred = [
      'llama-3.3-70b-versatile',
      'meta-llama/llama-4-maverick-17b-128e-instruct',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'qwen/qwen3-32b',
      'llama-3.1-8b-instant'
    ];
  
    const candidateModels = [
      ...preferred,
      ...availableIds.filter(id => !blockedKeywords.some(k => id.toLowerCase().includes(k)))
    ].filter((v, i, a) => availableIds.includes(v) && a.indexOf(v) === i);
  
    const extractTag = (text, tag) => {
      const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return match ? match[1].trim() : '';
    };
  
    for (const model of candidateModels) {
      try {
        console.log('Trying Groq Model:', model);
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.85,
            max_tokens: 3000
          })
        });
  
        const data = await response.json();
        const rawText = data?.choices?.[0]?.message?.content || '';
  
        const topic = extractTag(rawText, 'TOPIC');
        const layout_concept = extractTag(rawText, 'LAYOUT') || 'Custom Executive Card';
        const badge = extractTag(rawText, 'BADGE') || 'WEBOMIZE INSIGHT';
        const pro_tip = extractTag(rawText, 'PRO_TIP') || 'Engineering growth systems for modern agencies and founders.';
        const card_inner_html = extractTag(rawText, 'HTML');
        const linkedin_post = extractTag(rawText, 'LINKEDIN');
        const meta_caption = extractTag(rawText, 'META');
  
        if (topic && card_inner_html && meta_caption) {
          return { topic, layout_concept, badge, pro_tip, card_inner_html, linkedin_post, meta_caption };
        }
        console.log(`Model ${model} missed required tags, trying next...`);
      } catch (err) {
        console.log(`Model ${model} error:`, err.message);
      }
    }
  
    throw new Error('All Groq models failed to generate valid post tags');
  }

async function renderWebomizeCard(post) {
  let logoHtml = `<div class="wb-logo-fallback">W</div>`;
  if (fs.existsSync('./logo.png')) {
    const logoBase64 = fs.readFileSync('./logo.png').toString('base64');
    logoHtml = `<img src="data:image/png;base64,${logoBase64}" class="wb-brand-logo" />`;
  }

  const headerHtml = `
    <div class="wb-header">
      <div class="wb-brand-wrap">
        ${logoHtml}
        <div>
          <div class="wb-brand-name">Webomize</div>
          <div class="wb-brand-sub">Software & AI Agency</div>
        </div>
      </div>
      <div class="wb-pill">${post.badge}</div>
    </div>`;

  const footerHtml = `
    <div class="wb-footer">
      <div class="wb-pro-tip">${post.pro_tip}</div>
      <div class="wb-cta-tag">@webomize_official</div>
    </div>`;

  let inner = post.card_inner_html
    .replace('{{HEADER}}', '')
    .replace('{{FOOTER}}', '');

  const html = `<!DOCTYPE html>
<html>
<head>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px;
    height: 1080px;
    background: radial-gradient(circle at 85% 15%, rgba(37, 99, 235, 0.28) 0%, rgba(6, 11, 25, 1) 55%),
                radial-gradient(circle at 15% 88%, rgba(56, 189, 248, 0.18) 0%, rgba(6, 11, 25, 1) 50%),
                #060B19;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif;
    color: #F8FAFC;
    padding: 64px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
    overflow: hidden;
  }
  .wb-grid-overlay {
    position: absolute;
    inset: 0;
    background-image: linear-gradient(rgba(56, 189, 248, 0.04) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(56, 189, 248, 0.04) 1px, transparent 1px);
    background-size: 54px 54px;
    pointer-events: none;
  }
  .wb-header { display: flex; align-items: center; justify-content: space-between; z-index: 2; }
  .wb-brand-wrap { display: flex; align-items: center; gap: 18px; }
  .wb-brand-logo { width: 66px; height: 66px; object-fit: contain; border-radius: 14px; }
  .wb-logo-fallback { width: 64px; height: 64px; border-radius: 16px; background: linear-gradient(135deg, #2563EB, #38BDF8); display: flex; align-items: center; justify-content: center; font-size: 36px; font-weight: 900; }
  .wb-brand-name { font-size: 30px; font-weight: 800; letter-spacing: 0.5px; color: #FFFFFF; }
  .wb-brand-sub { font-size: 15px; color: #94A3B8; letter-spacing: 1px; text-transform: uppercase; }
  .wb-pill { background: rgba(37, 99, 235, 0.2); border: 1px solid rgba(56, 189, 248, 0.45); color: #38BDF8; padding: 12px 24px; border-radius: 999px; font-size: 17px; font-weight: 700; letter-spacing: 1.5px; }
  .wb-canvas-stage { z-index: 2; width: 100%; max-height: 700px; display: flex; flex-direction: column; justify-content: center; }
  .wb-footer { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid rgba(148, 163, 184, 0.2); padding-top: 24px; z-index: 2; }
  .wb-pro-tip { font-size: 21px; color: #38BDF8; font-weight: 600; max-width: 740px; }
  .wb-cta-tag { font-size: 19px; font-weight: 700; color: #FFFFFF; background: #2563EB; padding: 12px 24px; border-radius: 12px; }
</style>
</head>
<body>
  <div class="wb-grid-overlay"></div>
  ${headerHtml}
  <div class="wb-canvas-stage">
    ${inner}
  </div>
  ${footerHtml}
</body>
</html>`;

  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'networkidle0' });
  const buffer = await page.screenshot({ type: 'jpeg', quality: 95 });
  await browser.close();

  // Unique timestamped filename taake Instagram par kabhi purani cached image na aaye
  const fileName = `posts/post-${Date.now()}.jpg`;
  fs.mkdirSync('./posts', { recursive: true });
  fs.writeFileSync(`./${fileName}`, buffer);

  const repo = process.env.GITHUB_REPOSITORY || 'MuneebRana875/webomize-n8n';
  const ghToken = process.env.GITHUB_TOKEN;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${fileName}`;

  const uploadRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${ghToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'WebomizeBot'
    },
    body: JSON.stringify({
      message: `Upload ${fileName}`,
      content: buffer.toString('base64')
    })
  });
  const uploadData = await uploadRes.json();
  const commitSha = uploadData.commit?.sha || 'main';
  const publicUrl = `https://raw.githubusercontent.com/${repo}/${commitSha}/${fileName}`;

  await new Promise(r => setTimeout(r, 3000));

  return { buffer, publicUrl };
}

async function publishToFacebook(imageBuffer, caption) {
  const pageId = process.env.FB_PAGE_ID;
  const token = process.env.META_ACCESS_TOKEN;
  if (!pageId || !token) return console.log('Skipping Facebook: Missing credentials');

  const form = new FormData();
  form.append('source', new Blob([imageBuffer], { type: 'image/jpeg' }), 'webomize.jpg');
  form.append('caption', caption);
  form.append('access_token', token);

  const res = await fetch(`https://graph.facebook.com/v21.0/${pageId}/photos`, {
    method: 'POST',
    body: form
  });
  console.log('Facebook Response:', await res.json());
}

async function publishToInstagram(imageUrl, caption) {
  const igId = process.env.IG_USER_ID;
  const token = process.env.META_ACCESS_TOKEN;
  if (!igId || !token) return console.log('Skipping Instagram: Missing credentials');

  const containerRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: imageUrl, caption, access_token: token })
  });
  const container = await containerRes.json();
  if (!container.id) return console.error('IG Container Error:', container);

  await new Promise(r => setTimeout(r, 8000));

  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: container.id, access_token: token })
  });
  console.log('Instagram Response:', await publishRes.json());
}

async function publishToLinkedIn(imageBuffer, text) {
  const token = process.env.LINKEDIN_ACCESS_TOKEN;
  if (!token) return console.log('Skipping LinkedIn: Missing LINKEDIN_ACCESS_TOKEN');

  let authorUrn = process.env.LINKEDIN_ORG_URN;
  if (!authorUrn || !authorUrn.startsWith('urn:li:person:')) {
    const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const meData = await meRes.json();
    if (!meData.sub) return console.error('LinkedIn UserInfo Error:', meData);
    authorUrn = `urn:li:person:${meData.sub}`;
  }

  const registerRes = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
        owner: authorUrn,
        serviceRelationships: [{ relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' }]
      }
    })
  });
  const regData = await registerRes.json();
  if (!regData.value) return console.error('LinkedIn Register Error:', regData);

  const uploadUrl = regData.value.uploadMechanism['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'].uploadUrl;
  const asset = regData.value.asset;

  await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
    body: imageBuffer
  });

  const postRes = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0'
    },
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text },
          shareMediaCategory: 'IMAGE',
          media: [{ status: 'READY', media: asset }]
        }
      },
      visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' }
    })
  });
  console.log('LinkedIn Response:', await postRes.json());
}

async function main() {
  const post = await generatePost();
  console.log('Generated New Idea:', post.topic, '| Layout:', post.layout_concept);

  const { buffer, publicUrl } = await renderWebomizeCard(post);
  console.log('Rendered Branded Card:', publicUrl);

  await Promise.allSettled([
    publishToFacebook(buffer, post.meta_caption),
    publishToInstagram(publicUrl, post.meta_caption),
    publishToLinkedIn(buffer, post.linkedin_post)
  ]);

  pastTopics.push(post.topic);
  fs.writeFileSync('./topics.json', JSON.stringify(pastTopics, null, 2));

  pastLayouts.push(post.layout_concept);
  fs.writeFileSync('./layouts.json', JSON.stringify(pastLayouts, null, 2));
}

main();