import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer';
import { CARD_DIMENSIONS, PATHS } from '../config.js';
import { logger } from '../utils/logger.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function loadLogoMarkup(logoPath = PATHS.logo) {
  if (!fs.existsSync(logoPath)) {
    return '<div class="wb-logo-fallback">W</div>';
  }
  const logoBase64 = fs.readFileSync(logoPath).toString('base64');
  return `<img src="data:image/png;base64,${logoBase64}" class="wb-brand-logo" alt="Webomize Logo" />`;
}

export function buildCardDocument(post, logoMarkup) {
  const safeBadge = escapeHtml(post.badge);
  const safeProTip = escapeHtml(post.pro_tip);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${CARD_DIMENSIONS.width}px;
    height: ${CARD_DIMENSIONS.height}px;
    overflow: hidden;
  }
  body {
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
  }
  .wb-grid-overlay {
    position: absolute;
    inset: 0;
    background-image: linear-gradient(rgba(56, 189, 248, 0.04) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(56, 189, 248, 0.04) 1px, transparent 1px);
    background-size: 54px 54px;
    pointer-events: none;
  }
  .wb-header { display: flex; align-items: center; justify-content: space-between; z-index: 2; flex-shrink: 0; }
  .wb-brand-wrap { display: flex; align-items: center; gap: 18px; }
  .wb-brand-logo { width: 66px; height: 66px; object-fit: contain; border-radius: 14px; }
  .wb-logo-fallback { width: 64px; height: 64px; border-radius: 16px; background: linear-gradient(135deg, #2563EB, #38BDF8); display: flex; align-items: center; justify-content: center; font-size: 36px; font-weight: 900; }
  .wb-brand-name { font-size: 30px; font-weight: 800; letter-spacing: 0.5px; color: #FFFFFF; }
  .wb-brand-sub { font-size: 15px; color: #94A3B8; letter-spacing: 1px; text-transform: uppercase; }
  .wb-pill { background: rgba(37, 99, 235, 0.2); border: 1px solid rgba(56, 189, 248, 0.45); color: #38BDF8; padding: 12px 24px; border-radius: 999px; font-size: 17px; font-weight: 700; letter-spacing: 1.5px; }
  .wb-canvas-stage {
    z-index: 2;
    width: 100%;
    height: ${CARD_DIMENSIONS.maxStageHeight}px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .wb-stage-root {
    width: 100%;
  }
  .wb-footer { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid rgba(148, 163, 184, 0.2); padding-top: 24px; z-index: 2; flex-shrink: 0; gap: 20px; }
  .wb-pro-tip { font-size: 21px; color: #38BDF8; font-weight: 600; max-width: 720px; line-height: 1.35; }
  .wb-cta-tag { font-size: 19px; font-weight: 700; color: #FFFFFF; background: #2563EB; padding: 12px 24px; border-radius: 12px; white-space: nowrap; }
</style>
</head>
<body>
  <div class="wb-grid-overlay"></div>
  <div class="wb-header">
    <div class="wb-brand-wrap">
      ${logoMarkup}
      <div>
        <div class="wb-brand-name">Webomize</div>
        <div class="wb-brand-sub">Software &amp; AI Agency</div>
      </div>
    </div>
    <div class="wb-pill">${safeBadge}</div>
  </div>
  <div class="wb-canvas-stage">
    <div class="wb-stage-root" id="wb-stage-root">
      ${post.card_inner_html}
    </div>
  </div>
  <div class="wb-footer">
    <div class="wb-pro-tip">${safeProTip}</div>
    <div class="wb-cta-tag">@webomize_official</div>
  </div>
</body>
</html>`;
}

/**
 * Render the 1080x1080 branded card with Puppeteer, auto-fitting oversized content,
 * and write both latest-post.jpg and a timestamped file under posts/.
 */
export async function renderWebomizeCard(post, { writeFiles = true } = {}) {
  const logoMarkup = loadLogoMarkup();
  const html = buildCardDocument(post, logoMarkup);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  let buffer;
  let scaleApplied = 1;

  try {
    const page = await browser.newPage();
    await page.setViewport({
      width: CARD_DIMENSIONS.width,
      height: CARD_DIMENSIONS.height,
      deviceScaleFactor: 1
    });

    // Block unexpected external network requests so rendering never stalls
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('data:') || url.startsWith('about:') || url.startsWith('blob:')) {
        req.continue();
      } else {
        logger.warn(`Blocked external asset request in card HTML: ${url}`);
        req.abort();
      }
    });

    await page.setContent(html, { waitUntil: 'load', timeout: 15000 });

    // Auto-scale stage content if the LLM output slightly exceeds 685px height
    scaleApplied = await page.evaluate((maxHeight) => {
      const root = document.getElementById('wb-stage-root');
      if (!root) return 1;
      const rect = root.getBoundingClientRect();
      const naturalHeight = Math.max(root.scrollHeight, rect.height);
      if (naturalHeight > maxHeight && naturalHeight > 0) {
        const scale = Math.max(0.68, Math.floor((maxHeight / naturalHeight) * 100) / 100);
        root.style.transform = `scale(${scale})`;
        root.style.transformOrigin = 'center center';
        return scale;
      }
      return 1;
    }, CARD_DIMENSIONS.maxStageHeight);

    if (scaleApplied < 1) {
      logger.info(`Auto-scaled card stage content to ${(scaleApplied * 100).toFixed(0)}% to prevent clipping.`);
    }

    const rawScreenshot = await page.screenshot({
      type: 'jpeg',
      quality: CARD_DIMENSIONS.jpegQuality
    });
    buffer = Buffer.from(rawScreenshot);
  } finally {
    await browser.close();
  }

  const fileName = `posts/post-${Date.now()}.jpg`;
  const localFilePath = path.join(process.cwd(), fileName);

  if (writeFiles) {
    fs.mkdirSync(PATHS.postsDir, { recursive: true });
    fs.writeFileSync(localFilePath, buffer);
    fs.writeFileSync(PATHS.latestPostImage, buffer);
  }

  return {
    buffer,
    fileName,
    localFilePath: writeFiles ? localFilePath : null,
    scaleApplied
  };
}
