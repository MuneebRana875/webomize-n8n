import fs from 'fs';
import puppeteer from 'puppeteer';

const pastTopics = JSON.parse(fs.readFileSync('./topics.json', 'utf8'));

// Live trending business, AI & IT topics fetch karna (Google News Business/AI + Hacker News + Dev.to)
async function fetchLiveTrends() {
  const trends = [];

  // 1. Google News Business & AI Technology Live Headlines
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

  // 2. Hacker News Top Startup & Tech Discussions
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

  // 3. Dev.to Top Web & AI Articles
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

  const prompt = `You are Muneeb, Founder & CEO of Webomize — a full-stack web development (MERN, Next.js, WordPress), AI chatbot/automation, and white-label software engineering agency.

Below are LIVE trending topics happening right now across business news, tech startups, and AI communities:
---
${liveTrends}
---

Previously Posted Topics (NEVER REPEAT OR REPHRASE THESE):
${JSON.stringify(pastTopics.slice(-60))}

TASK:
Pick ONE compelling, timely angle inspired by these live trends that will directly attract **business owners, startup founders, and digital agency owners** looking for an IT, web development, or AI automation partner.

STRICT WRITING RULES:
1. **Attract Buyers, Not Junior Devs:** Never use dry textbook jargon (ban words like: hydration, TTFB, LCP, boilerplate, paradigm, synergy). Speak in terms of revenue, lead conversion, operational speed, saving payroll, AI automation, and competitive edge.
2. **Executive & Candid Tone:** Write like a sharp, grounded software agency founder sharing real-world insights—calm, authoritative, and direct.
3. **Zero Hype & Zero Clichés:** Ban words like "game-changer", "skyrocket", "unlock", "crush it", "elevate", "crowded market", "delve". No numbered emojis (1️⃣ 2️⃣).
4. **Card vs. Caption Separation:** Do NOT repeat the graphic card's 3 bullets word-for-word in the caption. The graphic card is a visual framework; the caption must tell a short, sharp business insight or real scenario with clean paragraph breaks (\\n\\n).

Return ONLY a raw JSON object (no markdown, no backticks) with these exact keys:
{
  "topic": "Short 4-6 word unique topic title",
  "badge": "2-4 WORD UPPERCASE CATEGORY TAG (e.g. AI AUTOMATION, AGENCY GROWTH, SAAS STRATEGY, WEB & CRO, AI SEARCH)",
  "headline": "Bold, high-impact 6-9 word headline for the graphic card that hooks a business owner",
  "bullet_1": "Concrete business/system outcome #1 (max 9 words)",
  "bullet_2": "Concrete business/system outcome #2 (max 9 words)",
  "bullet_3": "Concrete business/system outcome #3 (max 9 words)",
  "pro_tip": "One sharp 10-13 word founder takeaway for the bottom bar",
  "linkedin_post": "140-180 word executive B2B post with clean paragraph breaks (\\n\\n): 1 scroll-stopping business observation, 3 tactical takeaways using '—', and a natural closing inviting founders or agencies to message Webomize. End with 3 relevant hashtags.",
  "meta_caption": "65-85 word crisp caption for Instagram & Facebook with clean paragraph breaks (\\n\\n): 1 strong hook about a real business bottleneck, 2-3 lines on how modern web/AI engineering solves it, and a calm, direct CTA to DM Webomize. End with 4 relevant hashtags."
}`;

  const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` }
  });
  const modelsData = await modelsRes.json();
  const availableIds = (modelsData.data || []).map(m => m.id);

  const candidateModels = [
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'llama-3.3-70b-specdec',
    'qwen-qwq-32b',
    'llama-3.1-8b-instant',
    ...availableIds.filter(id => !id.includes('whisper') && !id.includes('guard') && !id.includes('gpt-oss'))
  ].filter((v, i, a) => availableIds.includes(v) && a.indexOf(v) === i);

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
          temperature: 0.85
        })
      });

      const data = await response.json();
      const rawText = data?.choices?.[0]?.message?.content || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.topic && parsed.headline && parsed.meta_caption) {
          return parsed;
        }
      }
      console.log(`Model ${model} returned invalid JSON, trying next...`);
    } catch (err) {
      console.log(`Model ${model} error:`, err.message);
    }
  }

  throw new Error('All Groq models failed to generate valid JSON');
}

async function renderWebomizeCard(post) {
  let logoHtml = `<div class="logo-fallback">W</div>`;
  if (fs.existsSync('./logo.png')) {
    const logoBase64 = fs.readFileSync('./logo.png').toString('base64');
    logoHtml = `<img src="data:image/png;base64,${logoBase64}" class="brand-logo" />`;
  }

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
    padding: 68px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
    overflow: hidden;
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image: linear-gradient(rgba(56, 189, 248, 0.05) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(56, 189, 248, 0.05) 1px, transparent 1px);
    background-size: 54px 54px;
    pointer-events: none;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    z-index: 2;
  }
  .brand-wrap {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .brand-logo {
    width: 68px;
    height: 68px;
    object-fit: contain;
    border-radius: 14px;
  }
  .logo-fallback {
    width: 64px;
    height: 64px;
    border-radius: 16px;
    background: linear-gradient(135deg, #2563EB, #38BDF8);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 36px;
    font-weight: 900;
  }
  .brand-name {
    font-size: 30px;
    font-weight: 800;
    letter-spacing: 0.5px;
    color: #FFFFFF;
  }
  .brand-sub {
    font-size: 15px;
    color: #94A3B8;
    letter-spacing: 1px;
    text-transform: uppercase;
  }
  .pill {
    background: rgba(37, 99, 235, 0.2);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #38BDF8;
    padding: 12px 24px;
    border-radius: 999px;
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 1.5px;
  }
  .main-card {
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(56, 189, 248, 0.22);
    box-shadow: 0 25px 60px rgba(0, 0, 0, 0.55);
    border-radius: 32px;
    padding: 56px;
    z-index: 2;
  }
  .headline {
    font-size: 54px;
    font-weight: 800;
    line-height: 1.18;
    letter-spacing: -0.8px;
    background: linear-gradient(180deg, #FFFFFF 40%, #BAE6FD 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin-bottom: 40px;
  }
  .bullets {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .bullet-item {
    display: flex;
    align-items: center;
    gap: 20px;
    background: rgba(30, 41, 59, 0.65);
    border-left: 5px solid #2563EB;
    padding: 20px 26px;
    border-radius: 16px;
    font-size: 26px;
    font-weight: 600;
    color: #E2E8F0;
  }
  .num {
    min-width: 40px;
    height: 40px;
    border-radius: 10px;
    background: linear-gradient(135deg, #2563EB, #38BDF8);
    color: #FFFFFF;
    font-size: 20px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    padding-top: 26px;
    z-index: 2;
  }
  .pro-tip {
    font-size: 21px;
    color: #38BDF8;
    font-weight: 600;
    max-width: 740px;
  }
  .cta-tag {
    font-size: 19px;
    font-weight: 700;
    color: #FFFFFF;
    background: #2563EB;
    padding: 12px 24px;
    border-radius: 12px;
  }
</style>
</head>
<body>
  <div class="grid-overlay"></div>
  <div class="header">
    <div class="brand-wrap">
      ${logoHtml}
      <div>
        <div class="brand-name">Webomize</div>
        <div class="brand-sub">Software & AI Agency</div>
      </div>
    </div>
    <div class="pill">${post.badge}</div>
  </div>

  <div class="main-card">
    <div class="headline">${post.headline}</div>
    <div class="bullets">
      <div class="bullet-item"><span class="num">01</span><span>${post.bullet_1}</span></div>
      <div class="bullet-item"><span class="num">02</span><span>${post.bullet_2}</span></div>
      <div class="bullet-item"><span class="num">03</span><span>${post.bullet_3}</span></div>
    </div>
  </div>

  <div class="footer">
    <div class="pro-tip">${post.pro_tip}</div>
    <div class="cta-tag">@webomize_official</div>
  </div>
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

  fs.writeFileSync('./latest-post.jpg', buffer);

  // GitHub API ke zariye direct public image URL banana (100% reliable for Instagram)
  const repo = process.env.GITHUB_REPOSITORY || 'MuneebRana875/webomize-n8n';
  const ghToken = process.env.GITHUB_TOKEN;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/latest-post.jpg`;

  let sha;
  const existing = await fetch(apiUrl, {
    headers: { Authorization: `Bearer ${ghToken}`, 'User-Agent': 'WebomizeBot' }
  });
  if (existing.ok) {
    const existingData = await existing.json();
    sha = existingData.sha;
  }

  const uploadRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${ghToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'WebomizeBot'
    },
    body: JSON.stringify({
      message: 'Update latest post card',
      content: buffer.toString('base64'),
      ...(sha ? { sha } : {})
    })
  });
  const uploadData = await uploadRes.json();
  const commitSha = uploadData.commit?.sha || 'main';
  const publicUrl = `https://raw.githubusercontent.com/${repo}/${commitSha}/latest-post.jpg`;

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
  const orgUrn = process.env.LINKEDIN_ORG_URN;
  const token = process.env.LINKEDIN_ACCESS_TOKEN;
  if (!orgUrn || !token) return console.log('Skipping LinkedIn: Missing credentials');

  const registerRes = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
        owner: orgUrn,
        serviceRelationships: [{ relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' }]
      }
    })
  });
  const regData = await registerRes.json();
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
      author: orgUrn,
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
  console.log('Generated New Idea:', post.topic);

  const { buffer, publicUrl } = await renderWebomizeCard(post);
  console.log('Rendered Branded Card:', publicUrl);

  await Promise.allSettled([
    publishToFacebook(buffer, post.meta_caption),
    publishToInstagram(publicUrl, post.meta_caption),
    publishToLinkedIn(buffer, post.linkedin_post)
  ]);

  pastTopics.push(post.topic);
  fs.writeFileSync('./topics.json', JSON.stringify(pastTopics, null, 2));
}

main();