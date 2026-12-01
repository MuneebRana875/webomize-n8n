import fs from 'fs';

const pastTopics = JSON.parse(fs.readFileSync('./topics.json', 'utf8'));

// Har roz naya angle taake posts repetitive na hon
const DAILY_ANGLES = [
  'Myth vs Reality in Web Development & Software Scaling',
  'Practical AI Chatbot & Automation Workflow for Businesses',
  'Website Speed, Core Web Vitals & Conversion Optimization Tip',
  'White-Label Software Development & Agency Scaling Insight',
  'Modern Full-Stack Architecture (MERN / Next.js / Cloud) Best Practice',
  'SEO & Answer Engine Optimization (AEO) for Modern Websites',
  'Real-World Problem & How Custom Software Solves It'
];

// Live trending tech topic fetch karna taake AI ko har roz fresh context mile
async function getTrendingTechContext() {
  try {
    const res = await fetch('https://dev.to/api/articles?top=1&per_page=5');
    const articles = await res.json();
    return articles.map(a => a.title).join(' | ');
  } catch {
    return 'AI agents, modern web performance, SaaS architecture';
  }
}

async function generatePost() {
  const todayAngle = DAILY_ANGLES[new Date().getDay()];
  const trendingContext = await getTrendingTechContext();

  const prompt = `You are the Creative Content Director for Webomize (a full-stack web development, AI chatbot, and white-label software agency).

Today's Content Angle: "${todayAngle}"
Current Developer Community Trends for Inspiration: "${trendingContext}"
Previously Used Topics (DO NOT REPEAT): ${JSON.stringify(pastTopics.slice(-40))}

Brainstorm ONE brand-new, high-value, actionable knowledge post idea that founders, business owners, or digital agencies will genuinely learn from.

Return ONLY valid JSON with these exact keys:
{
  "topic": "Short 4-6 word unique topic title",
  "image_prompt": "Minimalist modern 3D isometric tech illustration on dark navy background, glowing cyan and electric blue accents, clean corporate aesthetic, no text, no letters",
  "linkedin_post": "150-200 word insightful B2B post with a strong hook, 3 bullet takeaways, and 3 relevant hashtags",
  "meta_caption": "60-90 word punchy, practical caption for Instagram and Facebook ending with a subtle CTA to message Webomize and 5 relevant hashtags"
}`;

  // Available active model khud pick karega
  const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` }
  });
  const modelsData = await modelsRes.json();
  const availableIds = (modelsData.data || []).map(m => m.id);
  const preferredModels = [
    'llama-3.3-70b-specdec',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'qwen-qwq-32b',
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

async function publishToFacebook(imageUrl, caption) {
  const pageId = process.env.FB_PAGE_ID;
  const token = process.env.META_ACCESS_TOKEN;
  if (!pageId || !token) return console.log('Skipping Facebook: Missing credentials');

  const res = await fetch(`https://graph.facebook.com/v21.0/${pageId}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: imageUrl, caption, access_token: token })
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

  await new Promise(r => setTimeout(r, 5000));

  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: container.id, access_token: token })
  });
  console.log('Instagram Response:', await publishRes.json());
}

async function publishToLinkedIn(imageUrl, text) {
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

  const imgBuffer = Buffer.from(await (await fetch(imageUrl)).arrayBuffer());
  await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
    body: imgBuffer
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

  const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(post.image_prompt)}?width=1080&height=1080&nologo=true&seed=${Date.now()}`;

  await Promise.allSettled([
    publishToFacebook(imageUrl, post.meta_caption),
    publishToInstagram(imageUrl, post.meta_caption),
    publishToLinkedIn(imageUrl, post.linkedin_post)
  ]);

  pastTopics.push(post.topic);
  fs.writeFileSync('./topics.json', JSON.stringify(pastTopics, null, 2));
}

main();