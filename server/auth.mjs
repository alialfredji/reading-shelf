// Two doors, two checks.
// Web app (read.alfredji.com): Cloudflare Access signs every request; we verify that token here too.
// Connector (MCP host): OAuth token from Keycloak (Claude apps) or a long random token (jobs on mac13).
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createHash, timingSafeEqual } from 'node:crypto';

const env = process.env;
const list = v => String(v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

let accessJwks, kcJwks;

export async function checkAccess(req) {
  if (env.AUTH_DEV === '1') return { email: 'dev@localhost' };
  const token = req.headers['cf-access-jwt-assertion'];
  if (!token || !env.CF_ACCESS_TEAM || !env.CF_ACCESS_AUD) return null;
  accessJwks ||= createRemoteJWKSet(new URL(`https://${env.CF_ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`));
  try {
    const { payload } = await jwtVerify(token, accessJwks, {
      issuer: `https://${env.CF_ACCESS_TEAM}.cloudflareaccess.com`, audience: env.CF_ACCESS_AUD,
    });
    const email = String(payload.email || '').toLowerCase();
    return list(env.ALLOWED_EMAILS).includes(email) ? { email } : null;
  } catch { return null; }
}

function sameSecret(a, b) {
  const x = createHash('sha256').update(String(a)).digest(), y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

export async function checkBearer(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const token = m[1].trim();
  if (env.JOB_TOKEN && env.JOB_TOKEN.length >= 32 && sameSecret(token, env.JOB_TOKEN)) return { user: 'job' };
  if (!env.KC_ISSUER) return null;
  kcJwks ||= createRemoteJWKSet(new URL(`${env.KC_ISSUER}/protocol/openid-connect/certs`));
  try {
    const { payload } = await jwtVerify(token, kcJwks, { issuer: env.KC_ISSUER });
    const azp = String(payload.azp || '').toLowerCase();
    const user = String(payload.preferred_username || '').toLowerCase();
    if (!list(env.KC_CLIENTS).includes(azp) || !list(env.KC_USERS).includes(user)) return null;
    return { user, client: azp };
  } catch { return null; }
}
