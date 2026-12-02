const SENSITIVE_ENV_KEYS = [
  'GROQ_API_KEY',
  'META_ACCESS_TOKEN',
  'LINKEDIN_ACCESS_TOKEN',
  'GITHUB_TOKEN'
];

/**
 * Redact known secret values from log messages so credentials never leak in CI logs.
 * @param {string} message
 * @returns {string}
 */
export function redactSecrets(message) {
  let safe = String(message ?? '');
  for (const key of SENSITIVE_ENV_KEYS) {
    const val = process.env[key];
    if (val && val.length >= 6) {
      safe = safe.replaceAll(val, `[REDACTED:${key}]`);
    }
  }
  safe = safe.replace(/(access_token=)[^&\s]+/gi, '$1[REDACTED]');
  safe = safe.replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]+/gi, '$1[REDACTED]');
  return safe;
}

function formatLine(level, message, meta) {
  const ts = new Date().toISOString();
  const base = `[${ts}] [${level}] ${redactSecrets(message)}`;
  if (meta === undefined) return base;
  const serialized = typeof meta === 'string' ? meta : JSON.stringify(meta);
  return `${base} ${redactSecrets(serialized)}`;
}

export const logger = {
  info(msg, meta) {
    console.log(formatLine('INFO', msg, meta));
  },
  warn(msg, meta) {
    console.warn(formatLine('WARN', msg, meta));
  },
  error(msg, meta) {
    console.error(formatLine('ERROR', msg, meta));
  },
  success(msg, meta) {
    console.log(formatLine('OK', msg, meta));
  }
};
