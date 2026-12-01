import fs from 'fs';
import puppeteer from 'puppeteer';

const pastTopics = JSON.parse(fs.readFileSync('./topics.json', 'utf8'));

// 7-Day Agency Founder & Tech Growth Curriculum
const DAILY_PILLARS = [
  {
    tag: 'AI AUTOMATION & AGENTS',
    focus: 'Practical AI agents, voice/WhatsApp bots, and workflow automations that save businesses 20+ hours/week and generate high-ticket retainers for agencies.'
  },
  {
    tag: 'AGENCY SCALING & CLIENTS',
    focus: 'Client acquisition systems, outbound frameworks, white-label delivery models, and closing $3k-$15k software deals without competing on price.'
  },
  {
    tag: 'WEB PERFORMANCE & CRO',
    focus: 'Core Web Vitals, sub-second load speeds, UI/UX psychology, and conversion rate optimization tricks that turn passive website traffic into booked calls.'
  },
  {
    tag: 'FULL-STACK ARCHITECTURE',
    focus: 'Modern MERN, Next.js, API scaling, database indexing, and cloud deployment shortcuts every CTO and software agency owner should implement.'
  },
  {
    tag: 'SEO & AI SEARCH (AEO)',
    focus: 'Ranking businesses on Google AND ChatGPT/Perplexity/Gemini using technical schema, programmatic SEO, and Answer Engine Optimization.'
  },
  {
    tag: 'SAAS & MVP ENGINEERING',
    focus: 'How founders launch profitable MVPs in 3 weeks instead of 6 months—tech stack shortcuts, payment/auth setup, and avoiding over-engineering.'
  },
  {
    tag: 'TECH MYTHS VS REALITY',
    focus: 'Contrarian truths about custom software vs no-code, hiring developers, technical debt, and why most agency websites fail to convert.'
  }
];

async function getTrendingTechContext() {
  try {
    const res = await fetch('https://dev.to/api/articles?top=1&per_page=5');
    const articles = await res.json();
    return articles.map(a => a.title).join(' | ');
  } catch {
    return 'AI agents, SaaS scaling, Next.js performance, B2B growth';
  }
}

async function generatePost() {
  const pillar = DAILY_PILLARS[new Date().getDay()];
  const trendingContext = await getTrendingTechContext();

  const prompt = `You are the Founder & Principal Architect at Webomize (a full-stack web development, AI automation, and white-label software engineering agency).

Today's Pillar: "${pillar.tag}"
Strategic Angle: "${pillar.focus}"
Live Developer Trends for Inspiration: "${trendingContext}"
Already Used Topics (NEVER REPEAT): ${JSON.stringify(pastTopics.slice(-50))}

Create ONE authoritative, executive-grade post for software/AI agency founders and B2B business owners.
STRICT TONE RULES:
- Write like a senior software architect and grounded agency founder—calm, analytical, direct, and credible.
- ZERO hype words ("game-changer", "skyrocket", "unlock", "crush it", "crowded market", "deserves", "elevate").
- ZERO numbered emoji badges (no 1️⃣ 2️⃣ 3️⃣) and max 1 subtle emoji per post (or none).
- Focus on concrete engineering decisions, ROI, client retention, or operational leverage.

Return ONLY valid JSON with these exact keys:
{
  "topic": "Short 4-6 word unique topic title",
  "badge": "${pillar.tag}",
  "headline": "Sharp, authoritative 6-9 word headline for the graphic card",
  "bullet_1": "Concrete engineering or growth takeaway #1 (max 9 words)",
  "bullet_2": "Concrete engineering or growth takeaway #2 (max 9 words)",
  "bullet_3": "Concrete engineering or growth takeaway #3 (max 9 words)",
  "pro_tip": "One concise 10-14 word architectural or business insight",
  "linkedin_post": "140-180 word executive B2B post: 1 sharp observation hook, 3 clean bullet points (using •), 1 practical takeaway, a calm invitation to connect/message Webomize, and 3 clean hashtags",
  "meta_caption": "65-85 word crisp, understated caption for Instagram & Facebook: 1 strong opening line, 3 clean bullet points (using •), a direct low-pressure CTA to message Webomize for a build or audit, and 4 relevant hashtags"
}`;

  const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` }
  });
  const modelsData = await modelsRes.json();
  const availableIds = (modelsData.data || []).map(m => m.id);
  const preferredModels = [
    'openai/gpt-oss-120b',
    'llama-3.3-70b-specdec',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'llama-3.1-8b-instant'
  ];
  const selectedModel = preferredModels.find(m => availableIds.includes(m))
    || availableIds.find(id => !id.includes('whisper') && !id.includes('guard'))
    || 'llama-3.1-8b-instant';

  console.log('Using Groq Model:', selectedModel);

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: selectedModel,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.85
    })
  });

  const data = await response.json();
  if (!data.choices) throw new Error(JSON.stringify(data));
  return JSON.parse(data.choices[0].message.content);
}

// Webomize Brand Color Palette (#060B19 Navy, #2563EB Royal Blue, #38BDF8 Cyan) + Real Logo Render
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
      <div class="pro-tip">💡 ${post.pro_tip}</div>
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