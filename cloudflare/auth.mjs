// Verifica firma, emisor, audiencia y correo del token de Cloudflare Access.
const decode = (part) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const jsonPart = (part) => JSON.parse(new TextDecoder().decode(decode(part)));
let cachedKeys;

export async function authenticate(request, env, fetchImpl = fetch) {
  const team = env.ACCESS_TEAM_DOMAIN;
  if (!team || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) || !env.ACCESS_AUD || !env.ACCESS_EMAIL) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = jsonPart(parts[0]);
    const claims = jsonPart(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== `https://${team}` ||
        !Array.isArray(claims.aud) || !claims.aud.includes(env.ACCESS_AUD) ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        (claims.nbf && claims.nbf > now) || claims.email?.toLowerCase() !== env.ACCESS_EMAIL.toLowerCase()) return null;
    if (!cachedKeys || cachedKeys.team !== team || cachedKeys.expires < Date.now() ||
        !cachedKeys.keys.some((k) => k.kid === header.kid)) {
      const response = await fetchImpl(`https://${team}/cdn-cgi/access/certs`);
      if (!response.ok) return null;
      const { keys } = await response.json();
      cachedKeys = { team, keys, expires: Date.now() + 300000 };
    }
    const jwk = cachedKeys.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return valid ? claims.email : null;
  } catch {
    return null;
  }
}
