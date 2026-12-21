import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const OFFICIAL_ENDPOINTS = Object.freeze({
  staging: 'https://mcp-staging.swiggy.com/food',
  live: 'https://mcp.swiggy.com/food',
});

const parseBoolean = (val, fallback) => {
  if (val === undefined || val === null || val === '') return fallback;
  const normalized = String(val).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return fallback;
};

/**
 * Lightweight portable .env parser (no external dotenv needed, Windows CRLF safe).
 * Never overwrites already-set process.env keys.
 */
export function loadLocalEnvFile(filePath = path.resolve(process.cwd(), '.env')) {
  if (!fs.existsSync(filePath)) return { loaded: false, path: filePath };
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  return { loaded: true, path: filePath };
}

const providerSchema = z.enum(['mock', 'staging', 'live']).default('mock');
const priceUnitSchema = z.enum(['unknown', 'rupees', 'paise']).default('unknown');

/**
 * Validates server environment config without throwing on missing optional remote values.
 * Any missing/contradictory remote setup disables remote search with explicit setup guidance
 * while leaving the local demo fully usable.
 */
export function loadConfig(env = process.env) {
  const providerParsed = providerSchema.safeParse((env.FOOD_PROVIDER || 'mock').trim().toLowerCase());
  const foodProvider = providerParsed.success ? providerParsed.data : 'mock';
  const configErrors = [];

  if (!providerParsed.success) {
    configErrors.push(
      'Invalid FOOD_PROVIDER. Expected mock, staging, or live. Local examples active.'
    );
  }

  const rawPort = Number(env.PORT || 4174);
  const port = Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 4174;

  const rawTimeout = Number(env.SWIGGY_TIMEOUT_MS || 8000);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 500
      ? Math.min(Math.round(rawTimeout), 30000)
      : 8000;

  const priceUnitParsed = priceUnitSchema.safeParse(
    (env.SWIGGY_REMOTE_PRICE_UNIT || 'unknown').trim().toLowerCase()
  );
  const remotePriceUnit = priceUnitParsed.success ? priceUnitParsed.data : 'unknown';

  const demoControls = parseBoolean(env.DEMO_CONTROLS, true);
  const clientId = (env.SWIGGY_CLIENT_ID || '').trim();
  const redirectUri = (
    env.SWIGGY_OAUTH_REDIRECT_URI || `http://localhost:${port}/api/connect/swiggy/callback`
  ).trim();

  let mcpUrl = (env.SWIGGY_MCP_URL || '').trim();
  if (foodProvider === 'staging' || foodProvider === 'live') {
    const expectedUrl = OFFICIAL_ENDPOINTS[foodProvider];
    if (!mcpUrl) {
      mcpUrl = expectedUrl;
    } else {
      const normalized = mcpUrl.replace(/\/+$/, '');
      if (!normalized.startsWith('https://')) {
        configErrors.push(
          `Remote MCP endpoint for ${foodProvider} must use HTTPS and match ${expectedUrl}.`
        );
      } else if (normalized !== expectedUrl) {
        configErrors.push(
          `Contradictory SWIGGY_MCP_URL for FOOD_PROVIDER=${foodProvider}. Expected ${expectedUrl}.`
        );
      } else {
        mcpUrl = normalized;
      }
    }
  } else {
    mcpUrl = mcpUrl ? mcpUrl.replace(/\/+$/, '') : OFFICIAL_ENDPOINTS.live;
  }

  // Validate redirect URI (allow loopback HTTP or HTTPS callback only)
  let redirectUriValid = false;
  try {
    const u = new URL(redirectUri);
    const isLoopback =
      u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1';
    const isAllowedScheme = u.protocol === 'https:' || (u.protocol === 'http:' && isLoopback);
    if (isAllowedScheme && !u.username && !u.password && !u.search && !u.hash && u.pathname === '/api/connect/swiggy/callback') {
      redirectUriValid = true;
    } else {
      configErrors.push(
        'SWIGGY_OAUTH_REDIRECT_URI must be HTTPS (or loopback HTTP) ending in /api/connect/swiggy/callback.'
      );
    }
  } catch {
    configErrors.push('SWIGGY_OAUTH_REDIRECT_URI is not a valid URL.');
  }

  // Validate campus coordinates for remote modes only
  const latStr = (env.SWIGGY_LATITUDE ?? '').toString().trim();
  const lngStr = (env.SWIGGY_LONGITUDE ?? '').toString().trim();
  let location = null;
  let locationConfigured = false;
  if (latStr !== '' || lngStr !== '') {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (
      latStr === '' ||
      lngStr === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      configErrors.push('SWIGGY_LATITUDE and SWIGGY_LONGITUDE must both be valid finite coordinates.');
    } else if (lat === 0 && lng === 0) {
      configErrors.push(
        'Synthetic coordinates (0, 0) are reserved for local fixture testing and cannot be forwarded to staging/live.'
      );
    } else {
      location = { latitude: lat, longitude: lng };
      locationConfigured = true;
    }
  }

  // Public campus reference, not a personal location or a verified delivery gate.
  // https://www.wikidata.org/wiki/Q12062406
  const useCampus=env.SWIGGY_CAMPUS==='nit-jamshedpur' && !latStr && !lngStr;
  if(useCampus){
    location={latitude:22.777017,longitude:86.144117};
    locationConfigured=true;
  }
  const remoteIssues = [];
  if (foodProvider !== 'mock') {
    const expectedUrl = OFFICIAL_ENDPOINTS[foodProvider];
    if (mcpUrl !== expectedUrl) {
      remoteIssues.push(`Set SWIGGY_MCP_URL=${expectedUrl} (or leave blank to use default).`);
    }
    if (!redirectUriValid) {
      remoteIssues.push('Set a valid SWIGGY_OAUTH_REDIRECT_URI ending in /api/connect/swiggy/callback.');
    }
    if (!locationConfigured) {
      remoteIssues.push('Set SWIGGY_LATITUDE and SWIGGY_LONGITUDE for the campus pickup point.');
    }
  }

  return Object.freeze({
    foodProvider,
    mcpUrl,
    redirectUri,
    redirectUriValid,
    clientId,
    location,
    locationConfigured,
    locationLabel:useCampus?'NIT Jamshedpur':locationConfigured?'Your campus':'',
    // A mock boot makes no requests. The operator must explicitly enable the remote provider.
    manualLive:foodProvider==='mock' ? loadConfig({...env,FOOD_PROVIDER:'live',SWIGGY_CAMPUS:'nit-jamshedpur'}) : null,
    remotePriceUnit,
    timeoutMs,
    port,
    demoControls,
    configErrors: Object.freeze(configErrors),
    remoteIssues: Object.freeze(remoteIssues),
    remoteReadyForAuth: foodProvider !== 'mock' && remoteIssues.length === 0,
  });
}

export function isOfficialEndpointAllowed(urlString, mode) {
  if (!urlString || typeof urlString !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) return false;
  const expected = OFFICIAL_ENDPOINTS[mode];
  if (!expected) return false;
  const cleanTarget = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  return cleanTarget === expected;
}