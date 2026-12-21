import crypto from 'node:crypto';
import { OFFICIAL_ENDPOINTS } from '../../config/env.js';

const PENDING_TTL_MS = 10 * 60 * 1000;
const REFRESH_BUFFER_SECONDS = 60;
const SESSION_COOKIE_NAME = 'messplus_session';

function base64Url(buffer) {
  return buffer.toString('base64url');
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge, method: 'S256' };
}

function isTrustedAuthHost(urlString, allowedOrigin) {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && allowedOrigin.startsWith('https:')) return false;
    return parsed.origin === allowedOrigin;
  } catch {
    return false;
  }
}

export function parseCookieHeader(cookieHeader) {
  const map = new Map();
  if (!cookieHeader || typeof cookieHeader !== 'string') return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map.set(k, v);
  }
  return map;
}

export function getOrCreateSessionId(req, res, { secure = false } = {}) {
  const cookies = parseCookieHeader(req.headers.cookie);
  let sid = cookies.get(SESSION_COOKIE_NAME);
  if (sid && /^[A-Za-z0-9_-]{24,64}$/.test(sid)) {
    return sid;
  }
  sid = base64Url(crypto.randomBytes(24));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sid)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=86400',
  ];
  if (secure) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
  return sid;
}

/**
 * In-memory OAuth 2.1 + PKCE S256 manager for deferred Swiggy MCP connection.
 * - Never auto-initiates OAuth on startup.
 * - Never stores tokens in browser storage, snapshots, logs, or files.
 * - Clears tokens on disconnect or shutdown.
 * - Injectable fetchImpl + nowFn + allowedOriginOverride ONLY for isolated unit tests.
 */
export function createOAuthManager({
  config,
  fetchImpl = globalThis.fetch,
  nowFn = () => Date.now(),
  allowedOriginOverride = null,
}) {
  const pendingStates = new Map(); // state -> { sessionId, codeVerifier, clientId, tokenEndpoint, redirectUri, createdAt }
  const sessions = new Map(); // sessionId -> { accessToken, refreshToken, expiresAtMs, scope, clientId, tokenEndpoint, capabilityChecked }
  const metadataCache = new Map(); // origin -> { authorizationEndpoint, tokenEndpoint, registrationEndpoint }
  const refreshing = new Map();
  let registeredClientId;

  function getTrustedOrigin() {
    if (allowedOriginOverride) return new URL(allowedOriginOverride).origin;
    const base = OFFICIAL_ENDPOINTS[config.foodProvider] || OFFICIAL_ENDPOINTS.live;
    return new URL(base).origin;
  }

  function pruneExpiredPending() {
    const now = nowFn();
    for (const [state, entry] of pendingStates.entries()) {
      if (now - entry.createdAt > PENDING_TTL_MS) {
        pendingStates.delete(state);
      }
    }
  }

  async function discoverMetadata() {
    const trustedOrigin = getTrustedOrigin();
    if (metadataCache.has(trustedOrigin)) {
      return metadataCache.get(trustedOrigin);
    }

    const fetchWithTimeout = async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        return await fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    // RFC 9728 protected-resource metadata (best-effort)
    let authServerOrigin = trustedOrigin;
    try {
      const prmRes = await fetchWithTimeout(`${trustedOrigin}/.well-known/oauth-protected-resource`);
      if (prmRes.ok) {
        const prm = await prmRes.json();
        const candidate = Array.isArray(prm.authorization_servers) ? prm.authorization_servers[0] : null;
        if (typeof candidate === 'string' && isTrustedAuthHost(candidate, trustedOrigin)) {
          authServerOrigin = new URL(candidate).origin;
        }
      }
    } catch {
      // Proceed with direct RFC 8414 check on the trusted origin
    }

    const asRes = await fetchWithTimeout(`${authServerOrigin}/.well-known/oauth-authorization-server`);
    if (!asRes.ok) {
      throw new Error(`Could not discover OAuth metadata (HTTP ${asRes.status}).`);
    }
    const asMeta = await asRes.json();
    const authorizationEndpoint = asMeta.authorization_endpoint;
    const tokenEndpoint = asMeta.token_endpoint;
    const registrationEndpoint = asMeta.registration_endpoint || null;

    if (
      !isTrustedAuthHost(authorizationEndpoint, trustedOrigin) ||
      !isTrustedAuthHost(tokenEndpoint, trustedOrigin)
    ) {
      throw new Error('Authorization metadata pointed to an untrusted host. Connection blocked.');
    }
    if (registrationEndpoint && !isTrustedAuthHost(registrationEndpoint, trustedOrigin)) {
      throw new Error('Dynamic registration endpoint pointed to an untrusted host. Connection blocked.');
    }

    const info = { authorizationEndpoint, tokenEndpoint, registrationEndpoint };
    metadataCache.set(trustedOrigin, info);
    return info;
  }

  async function resolveClientId(meta, redirectUri) {
    if (config.clientId || registeredClientId) return config.clientId || registeredClientId;
    if (!meta.registrationEndpoint) {
      throw new Error(
        'No SWIGGY_CLIENT_ID configured and authorization server does not advertise dynamic client registration.'
      );
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const regRes = await fetchImpl(meta.registrationEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        redirect: 'error',
        body: JSON.stringify({
          client_name: 'Mess+ Local Prototype',
          redirect_uris: [redirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          scope: 'mcp:tools',
        }),
        signal: controller.signal,
      });
      if (!regRes.ok) {
        throw Object.assign(new Error('Registration failed'),{
          code:[400,401,403].includes(regRes.status)?'CALLBACK_REJECTED':'REGISTRATION_FAILED'
        });
      }
      const reg = await regRes.json();
      if (!reg || typeof reg.client_id !== 'string' || !reg.client_id.trim()) {
        throw new Error('Dynamic client registration returned no client_id.');
      }
      registeredClientId = reg.client_id.trim();
      return registeredClientId;
    } finally {
      clearTimeout(timer);
    }
  }

  async function beginAuthorization({ sessionId }) {
    if (config.foodProvider === 'mock') {
      return {
        ok: false,
        status: 400,
        code: 'MOCK_MODE_NO_OAUTH',
        message: 'OAuth is disabled in mock mode. Switch FOOD_PROVIDER to staging or live to connect later.',
      };
    }
    if (!config.remoteReadyForAuth) {
      return {
        ok: false,
        status: 400,
        code: 'REMOTE_CONFIG_INCOMPLETE',
        message: config.remoteIssues.join(' '),
      };
    }

    pruneExpiredPending();
    let meta;
    let clientId;
    try {
      meta = await discoverMetadata();
      clientId = await resolveClientId(meta, config.redirectUri);
    } catch (error) {
      return {
        ok: false,
        status: 502,
        code: ['CALLBACK_REJECTED','REGISTRATION_FAILED'].includes(error.code) ? error.code : 'OAUTH_DISCOVERY_FAILED',
        message: 'Swiggy registration or metadata unavailable. Check the endpoint and callback approval.',
      };
    }

    const pkce = createPkcePair();
    const state = base64Url(crypto.randomBytes(24));
    pendingStates.set(state, {
      sessionId,
      codeVerifier: pkce.verifier,
      clientId,
      tokenEndpoint: meta.tokenEndpoint,
      redirectUri: config.redirectUri,
      createdAt: nowFn(),
    });

    const authUrl = new URL(meta.authorizationEndpoint);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', config.redirectUri);
    authUrl.searchParams.set('scope', 'mcp:tools');
    authUrl.searchParams.set('code_challenge', pkce.challenge);
    authUrl.searchParams.set('code_challenge_method', pkce.method);
    authUrl.searchParams.set('state', state);

    return { ok: true, authorizationUrl: authUrl.toString(), state };
  }

  async function handleCallback({ sessionId, code, state, error }) {
    pruneExpiredPending();

    if (error) {
      if (pendingStates.get(state)?.sessionId === sessionId) pendingStates.delete(state);
      return {
        ok: false,
        status: 400,
        code: 'PROVIDER_DENIED',
        message: 'Authorization was declined by the provider.',
      };
    }

    if (!state || !pendingStates.has(state)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STATE',
        message: 'OAuth state was missing, expired, already used, or invalid.',
      };
    }

    const pending = pendingStates.get(state);
    // Single-use state consumption to prevent replay!
    pendingStates.delete(state);

    if (pending.sessionId !== sessionId) {
      return {
        ok: false,
        status: 403,
        code: 'SESSION_MISMATCH',
        message: 'OAuth callback did not match the initiating browser session.',
      };
    }

    if (!code || typeof code !== 'string') {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_CODE',
        message: 'Authorization callback did not include an authorization code.',
      };
    }

    const body = JSON.stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.codeVerifier,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    let tokenRes;
    try {
      tokenRes = await fetchImpl(pending.tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        redirect: 'error',
        body,
        signal: controller.signal,
      });
    } catch {
      return {
        ok: false,
        status: 502,
        code: 'TOKEN_EXCHANGE_NETWORK_ERROR',
        message: 'Could not reach the authorization server to exchange the code.',
      };
    } finally {
      clearTimeout(timer);
    }

    if (!tokenRes.ok) {
      return {
        ok: false,
        status: 401,
        code: 'TOKEN_EXCHANGE_FAILED',
        message: `Token exchange failed (HTTP ${tokenRes.status}). Please reconnect.`,
      };
    }

    const tokenJson = await tokenRes.json().catch(() => null);
    if (!tokenJson || typeof tokenJson.access_token !== 'string' || !tokenJson.access_token) {
      return {
        ok: false,
        status: 502,
        code: 'MALFORMED_TOKEN_RESPONSE',
        message: 'Authorization server returned an invalid token payload.',
      };
    }

    const expiresInSec =
      typeof tokenJson.expires_in === 'number' && tokenJson.expires_in > 0
        ? tokenJson.expires_in
        : 3600;

    sessions.set(sessionId, {
      accessToken: tokenJson.access_token,
      refreshToken: typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token : null,
      expiresAtMs: nowFn() + expiresInSec * 1000,
      scope: typeof tokenJson.scope === 'string' ? tokenJson.scope : 'mcp:tools',
      clientId: pending.clientId,
      tokenEndpoint: pending.tokenEndpoint,
      capabilityChecked: false,
    });

    return { ok: true };
  }

  function refreshSessionToken(sessionId) {
    if (refreshing.has(sessionId)) return refreshing.get(sessionId);
    const task = rotateToken(sessionId).finally(() => refreshing.delete(sessionId));
    refreshing.set(sessionId, task);
    return task;
  }

  async function rotateToken(sessionId) {
    const rec = sessions.get(sessionId);
    if (!rec || !rec.refreshToken) {
      sessions.delete(sessionId);
      return { ok: false, code: 'RECONNECT_REQUIRED', message: 'Session expired. Please reconnect Swiggy.' };
    }

    const body = JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: rec.refreshToken,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    let res;
    try {
      res = await fetchImpl(rec.tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        redirect: 'error',
        body,
        signal: controller.signal,
      });
    } catch {
      return { ok: false, code: 'REFRESH_NETWORK_ERROR', message: 'Could not refresh authorization token.' };
    } finally {
      clearTimeout(timer);
    }

    if (sessions.get(sessionId) !== rec) return {ok:false,code:'SESSION_CHANGED'};
    if (!res.ok) {
      if (res.status >= 500 || res.status === 429) return { ok:false, code:'REFRESH_NETWORK_ERROR' };
      sessions.delete(sessionId);
      return { ok: false, code: 'RECONNECT_REQUIRED', message: 'Authorization refresh failed. Please reconnect.' };
    }

    const json = await res.json().catch(() => null);
    if (sessions.get(sessionId) !== rec) return {ok:false,code:'SESSION_CHANGED'};
    if (!json || typeof json.access_token !== 'string' || !json.access_token) {
      sessions.delete(sessionId);
      return { ok: false, code: 'MALFORMED_TOKEN_RESPONSE', message: 'Invalid refresh token response.' };
    }

    const expiresInSec =
      typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 3600;

    // Replace rotated refresh token if returned!
    sessions.set(sessionId, {
      ...rec,
      accessToken: json.access_token,
      refreshToken:
        typeof json.refresh_token === 'string' && json.refresh_token ? json.refresh_token : rec.refreshToken,
      expiresAtMs: nowFn() + expiresInSec * 1000,
    });

    return { ok: true, accessToken: json.access_token };
  }

  async function getValidAccessToken(sessionId) {
    const rec = sessions.get(sessionId);
    if (!rec) {
      return { ok: false, code: 'NOT_CONNECTED', message: 'Connect Swiggy first to run remote discovery.' };
    }
    if (nowFn() >= rec.expiresAtMs - REFRESH_BUFFER_SECONDS * 1000) {
      return refreshSessionToken(sessionId);
    }
    return { ok: true, accessToken: rec.accessToken };
  }

  function markCapabilityVerified(sessionId, ok) {
    const rec = sessions.get(sessionId);
    if (!rec) return;
    rec.capabilityChecked = Boolean(ok);
  }

  function isConnected(sessionId) {
    const rec = sessions.get(sessionId);
    return Boolean(rec?.accessToken && (rec.expiresAtMs > nowFn() || rec.refreshToken));
  }

  function isVerified(sessionId) {
    const rec = sessions.get(sessionId);
    return Boolean(rec && rec.accessToken && rec.capabilityChecked);
  }

  function disconnect(sessionId) {
    sessions.delete(sessionId);
    for (const [st, entry] of pendingStates.entries()) {
      if (entry.sessionId === sessionId) pendingStates.delete(st);
    }
  }

  function clearAll() {
    sessions.clear();
    pendingStates.clear();
  }

  return {
    beginAuthorization,
    handleCallback,
    getValidAccessToken,
    refreshSessionToken,
    markCapabilityVerified,
    isConnected,
    isVerified,
    disconnect,
    clearAll,
  };
}