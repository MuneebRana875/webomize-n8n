import { fetchWithRetry, sleep } from '../utils/http.js';
import { logger } from '../utils/logger.js';

/**
 * Resolve LinkedIn author URN from env (`urn:li:organization:...`, `urn:li:person:...`,
 * or numeric org ID) or fall back to `/v2/userinfo` for personal posting.
 */
export async function resolveLinkedInAuthorUrn(envUrn, token) {
  const trimmed = String(envUrn || '').trim();
  if (trimmed.startsWith('urn:li:organization:') || trimmed.startsWith('urn:li:person:')) {
    return trimmed;
  }
  if (/^\d+$/.test(trimmed)) {
    return `urn:li:organization:${trimmed}`;
  }

  const { response, data } = await fetchWithRetry(
    'https://api.linkedin.com/v2/userinfo',
    { headers: { Authorization: `Bearer ${token}` } },
    { timeoutMs: 12000, retries: 1, label: 'LinkedIn /v2/userinfo' }
  );

  if (!response.ok || !data?.sub) {
    const errMsg = data?.message || data?.error_description || `HTTP ${response.status}`;
    throw new Error(`LinkedIn userinfo failed: ${errMsg}`);
  }

  return `urn:li:person:${data.sub}`;
}

export async function publishToFacebook(imageBuffer, caption, { apiVersion = 'v21.0' } = {}) {
  const pageId = process.env.FB_PAGE_ID;
  const token = process.env.META_ACCESS_TOKEN;
  if (!pageId || !token) {
    logger.warn('Skipping Facebook: missing FB_PAGE_ID or META_ACCESS_TOKEN');
    return { platform: 'facebook', status: 'skipped', reason: 'Missing credentials' };
  }

  const form = new FormData();
  form.append('source', new Blob([imageBuffer], { type: 'image/jpeg' }), 'webomize.jpg');
  form.append('caption', caption);
  form.append('access_token', token);

  const { response, data } = await fetchWithRetry(
    `https://graph.facebook.com/${apiVersion}/${pageId}/photos`,
    { method: 'POST', body: form },
    { timeoutMs: 25000, retries: 2, label: 'Facebook /photos' }
  );

  if (!response.ok || !data?.id) {
    const msg = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Facebook publish failed: ${msg}`);
  }

  logger.success(`Facebook published (id=${data.id})`);
  return { platform: 'facebook', status: 'published', id: data.id };
}

async function waitForInstagramContainer(containerId, token, apiVersion) {
  const maxAttempts = 15;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await sleep(3000);
    const url = `https://graph.facebook.com/${apiVersion}/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`;
    const { response, data } = await fetchWithRetry(
      url,
      {},
      { timeoutMs: 10000, retries: 1, label: 'Instagram container status' }
    );

    if (!response.ok) {
      logger.warn(`Instagram status check returned HTTP ${response.status} (attempt ${attempt}/${maxAttempts})`);
      continue;
    }

    const code = data?.status_code;
    if (code === 'FINISHED') return;
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Instagram media container failed (${code}): ${data?.status || 'Unknown error'}`);
    }
    logger.info(`Waiting for Instagram container processing (status=${code || 'IN_PROGRESS'}, attempt ${attempt}/${maxAttempts})`);
  }

  throw new Error('Timed out waiting for Instagram media container to finish processing.');
}

export async function publishToInstagram(imageUrl, caption, { apiVersion = 'v21.0' } = {}) {
  const igId = process.env.IG_USER_ID;
  const token = process.env.META_ACCESS_TOKEN;
  if (!igId || !token) {
    logger.warn('Skipping Instagram: missing IG_USER_ID or META_ACCESS_TOKEN');
    return { platform: 'instagram', status: 'skipped', reason: 'Missing credentials' };
  }
  if (!imageUrl) {
    throw new Error('Instagram publish failed: missing public imageUrl');
  }

  const { response: containerRes, data: container } = await fetchWithRetry(
    `https://graph.facebook.com/${apiVersion}/${igId}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: imageUrl, caption, access_token: token })
    },
    { timeoutMs: 20000, retries: 1, label: 'Instagram /media' }
  );

  if (!containerRes.ok || !container?.id) {
    const msg = container?.error?.message || `HTTP ${containerRes.status}`;
    throw new Error(`Instagram container creation failed: ${msg}`);
  }

  await waitForInstagramContainer(container.id, token, apiVersion);

  const { response: publishRes, data: publishData } = await fetchWithRetry(
    `https://graph.facebook.com/${apiVersion}/${igId}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creation_id: container.id, access_token: token })
    },
    { timeoutMs: 20000, retries: 2, label: 'Instagram /media_publish' }
  );

  if (!publishRes.ok || !publishData?.id) {
    const msg = publishData?.error?.message || `HTTP ${publishRes.status}`;
    throw new Error(`Instagram media_publish failed: ${msg}`);
  }

  logger.success(`Instagram published (id=${publishData.id})`);
  return { platform: 'instagram', status: 'published', id: publishData.id };
}

export async function publishToLinkedIn(imageBuffer, rawText) {
  const token = process.env.LINKEDIN_ACCESS_TOKEN;
  if (!token) {
    logger.warn('Skipping LinkedIn: missing LINKEDIN_ACCESS_TOKEN');
    return { platform: 'linkedin', status: 'skipped', reason: 'Missing credentials' };
  }

  const text = String(rawText || '').trim().slice(0, 2950);
  if (!text) {
    throw new Error('LinkedIn publish failed: post commentary text is empty.');
  }

  const authorUrn = await resolveLinkedInAuthorUrn(process.env.LINKEDIN_ORG_URN, token);

  const { response: regRes, data: regData } = await fetchWithRetry(
    'https://api.linkedin.com/v2/assets?action=registerUpload',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registerUploadRequest: {
          recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
          owner: authorUrn,
          serviceRelationships: [{ relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' }]
        }
      })
    },
    { timeoutMs: 15000, retries: 1, label: 'LinkedIn registerUpload' }
  );

  const uploadUrl =
    regData?.value?.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest']?.uploadUrl;
  const asset = regData?.value?.asset;

  if (!regRes.ok || !uploadUrl || !asset) {
    const msg = regData?.message || `HTTP ${regRes.status}`;
    throw new Error(`LinkedIn registerUpload failed: ${msg}`);
  }

  const { response: uploadRes, data: uploadData } = await fetchWithRetry(
    uploadUrl,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
      body: imageBuffer
    },
    { timeoutMs: 25000, retries: 2, label: 'LinkedIn image PUT' }
  );

  if (!uploadRes.ok) {
    const msg = typeof uploadData === 'object' ? uploadData?.message : uploadData;
    throw new Error(`LinkedIn image upload failed (HTTP ${uploadRes.status}): ${msg || 'Upload rejected'}`);
  }

  const { response: postRes, data: postData } = await fetchWithRetry(
    'https://api.linkedin.com/v2/ugcPosts',
    {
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
    },
    { timeoutMs: 20000, retries: 1, label: 'LinkedIn ugcPosts' }
  );

  if (!postRes.ok) {
    const msg = postData?.message || `HTTP ${postRes.status}`;
    throw new Error(`LinkedIn ugcPosts failed: ${msg}`);
  }

  const postId = postData?.id || postRes.headers.get('x-restli-id') || 'created';
  logger.success(`LinkedIn published (id=${postId}, author=${authorUrn})`);
  return { platform: 'linkedin', status: 'published', id: postId, authorUrn };
}
