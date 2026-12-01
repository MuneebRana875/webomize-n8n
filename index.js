import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pastTopics = JSON.parse(fs.readFileSync('./topics.json', 'utf8'));

async function generatePost() {
  const prompt = `You are the Social Media Strategist for Webomize, a modern full-stack web development, AI chatbot, and white-label software agency.
Generate ONE unique, practical, high-value tech/business knowledge post for today.
Avoid these previously covered topics: ${JSON.stringify(pastTopics.slice(-30))}

Return ONLY valid JSON (no markdown) with this exact structure:
{
  "topic": "Short 4-6 word topic title for logging",
  "image_prompt": "Minimalist modern 3D isometric tech illustration on dark navy background, glowing cyan and blue accents, clean corporate aesthetic, no text",
  "linkedin_post": "150-200 word insightful B2B post for founders and agency owners with clear takeaways and 3 relevant hashtags",
  "meta_caption": "60-90 word punchy, engaging caption for Instagram and Facebook with a subtle CTA to DM Webomize and 5 relevant hashtags"
}`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
    config: { responseMimeType: 'application/json' }
  });

  return JSON.parse(response.text);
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

  // Step 1: Create Media Container
  const containerRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: imageUrl, caption, access_token: token })
  });
  const container = await containerRes.json();
  if (!container.id) return console.error('IG Container Error:', container);

  // Wait 5 seconds for image processing
  await new Promise(r => setTimeout(r, 5000));

  // Step 2: Publish Media
  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: container.id, access_token: token })
  });
  console.log('Instagram Response:', await publishRes.json());
}

async function publishToLinkedIn(imageUrl, text) {
  const orgUrn = process.env.LINKEDIN_ORG_URN; // e.g., urn:li:organization:12345678
  const token = process.env.LINKEDIN_ACCESS_TOKEN;
  if (!orgUrn || !token) return console.log('Skipping LinkedIn: Missing credentials');

  // 1. Register Image Upload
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

  // 2. Download Image & Upload Binary to LinkedIn
  const imgBuffer = Buffer.from(await (await fetch(imageUrl)).arrayBuffer());
  await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
    body: imgBuffer
  });

  // 3. Create Post
  const postRes = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Restli-Protocol-Version': '2.0.0' },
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
  console.log('Generated Topic:', post.topic);

  // Free dynamic tech image URL
  const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(post.image_prompt)}?width=1080&height=1080&nologo=true&seed=${Date.now()}`;

  await Promise.allSettled([
    publishToFacebook(imageUrl, post.meta_caption),
    publishToInstagram(imageUrl, post.meta_caption),
    publishToLinkedIn(imageUrl, post.linkedin_post)
  ]);

  // Save topic so it never repeats
  pastTopics.push(post.topic);
  fs.writeFileSync('./topics.json', JSON.stringify(pastTopics, null, 2));
}

main();