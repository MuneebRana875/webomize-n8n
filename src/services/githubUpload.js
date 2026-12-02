import { fetchWithRetry, sleep } from '../utils/http.js';
import { logger } from '../utils/logger.js';

function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'WebomizeBot'
  };
}

async function ensureBranchExists(repo, targetBranch, token) {
  const headers = ghHeaders(token);
  const check = await fetchWithRetry(
    `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
    { headers },
    { timeoutMs: 10000, retries: 1, label: `GitHub check branch ${targetBranch}` }
  );

  if (check.response.ok) return targetBranch;

  // Fetch default branch SHA to create the dedicated media branch
  const repoInfo = await fetchWithRetry(
    `https://api.github.com/repos/${repo}`,
    { headers },
    { timeoutMs: 10000, retries: 1, label: 'GitHub repo metadata' }
  );
  const defaultBranch = repoInfo.data?.default_branch || 'main';

  if (targetBranch === defaultBranch) return defaultBranch;

  const baseRef = await fetchWithRetry(
    `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
    { headers },
    { timeoutMs: 10000, retries: 1, label: `GitHub base ref ${defaultBranch}` }
  );
  const baseSha = baseRef.data?.object?.sha;
  if (!baseRef.response.ok || !baseSha) {
    logger.warn(`Could not resolve base branch "${defaultBranch}", falling back to it.`);
    return defaultBranch;
  }

  const createRef = await fetchWithRetry(
    `https://api.github.com/repos/${repo}/git/refs`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ref: `refs/heads/${targetBranch}`,
        sha: baseSha
      })
    },
    { timeoutMs: 10000, retries: 1, label: `GitHub create branch ${targetBranch}` }
  );

  if (createRef.response.ok || createRef.response.status === 422) {
    logger.info(`Using dedicated GitHub media branch: ${targetBranch}`);
    return targetBranch;
  }

  logger.warn(`Could not create branch "${targetBranch}" (HTTP ${createRef.response.status}); falling back to "${defaultBranch}".`);
  return defaultBranch;
}

async function waitForPublicUrl(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      if (res.ok) return true;
    } catch {
      // ignore transient propagation failure
    }
    await sleep(1500);
  }
  return false;
}

/**
 * Upload a rendered JPEG card to GitHub so Meta's Instagram API can fetch it via HTTPS.
 * Uses a dedicated `media` branch by default to keep `main` history clean.
 */
export async function uploadCardToGitHub({ buffer, fileName, repo, branch = 'media' }) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error('Missing GITHUB_TOKEN environment variable (required to host image for Instagram).');
  }

  const targetBranch = await ensureBranchExists(repo, branch, token);
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${fileName}`;

  const { response, data } = await fetchWithRetry(
    apiUrl,
    {
      method: 'PUT',
      headers: ghHeaders(token),
      body: JSON.stringify({
        message: `Upload ${fileName}`,
        content: Buffer.from(buffer).toString('base64'),
        branch: targetBranch
      })
    },
    { timeoutMs: 20000, retries: 2, label: 'GitHub Contents Upload' }
  );

  if (!response.ok || !data?.commit?.sha) {
    const errMsg = data?.message || `HTTP ${response.status}`;
    throw new Error(`GitHub upload failed: ${errMsg}`);
  }

  const publicUrl = `https://raw.githubusercontent.com/${repo}/${data.commit.sha}/${fileName}`;
  const reachable = await waitForPublicUrl(publicUrl);
  if (!reachable) {
    logger.warn(`Public URL did not immediately return 200 on HEAD check: ${publicUrl}`);
  }

  return {
    publicUrl,
    commitSha: data.commit.sha,
    branch: targetBranch
  };
}
