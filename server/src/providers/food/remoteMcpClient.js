import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ALLOWED_MCP_TOOLS } from '../../config/defaults.js';
import { isOfficialEndpointAllowed } from '../../config/env.js';

const ALLOWED_SET = new Set(ALLOWED_MCP_TOOLS);

/**
 * Maps canonical app arguments to the server's advertised inputSchema keys
 * (e.g. latitude/longitude vs lat/lng, vegFilter number vs boolean).
 */
export function adaptArgumentsToSchema(toolName, canonicalArgs, inputSchema) {
  const props = inputSchema?.properties && typeof inputSchema.properties === 'object'
    ? inputSchema.properties
    : {};
  const hasKey = (k) => Object.prototype.hasOwnProperty.call(props, k);

  const out = {};
  if (canonicalArgs.query !== undefined) out.query = canonicalArgs.query;

  if (toolName==='search_restaurants' && canonicalArgs.offset>0) out.offset=canonicalArgs.offset;

  if (toolName === 'get_restaurant_menu') {
    out.restaurantId = canonicalArgs.restaurantId;
    if (hasKey('page') || Object.keys(props).length === 0) out.page = canonicalArgs.page ?? 1;
    if (hasKey('pageSize') || Object.keys(props).length === 0) {
      out.pageSize = Math.min(8, Math.max(1, canonicalArgs.pageSize ?? 5));
    }
  }

  if (toolName === 'search_menu') {
    // search_menu uses restaurantIdOfAddedItem to scope to a chosen restaurant
    if (hasKey('restaurantIdOfAddedItem') || Object.keys(props).length === 0) {
      out.restaurantIdOfAddedItem = canonicalArgs.restaurantId;
    } else if (hasKey('restaurantId')) {
      out.restaurantId = canonicalArgs.restaurantId;
    } else {
      throw Object.assign(new Error('Restaurant scope unavailable.'), {code:'SCHEMA_MISMATCH'});
    }
    if (canonicalArgs.vegOnly !== undefined) {
      const vegProp = props.vegFilter;
      if (vegProp && vegProp.type === 'boolean') {
        out.vegFilter = Boolean(canonicalArgs.vegOnly);
      } else {
        out.vegFilter = canonicalArgs.vegOnly ? 1 : 0;
      }
    }
    if (typeof canonicalArgs.nextOffset === 'number' && Number.isInteger(canonicalArgs.nextOffset)) {
      out[hasKey('nextOffset') && !hasKey('offset') ? 'nextOffset' : 'offset'] = canonicalArgs.nextOffset;
    }
  }

  // Location fields: prefer advertised schema names (lat/lng vs latitude/longitude)
  if (canonicalArgs.latitude !== undefined && canonicalArgs.longitude !== undefined) {
    if (hasKey('lat') && hasKey('lng') && !hasKey('latitude')) {
      out.lat = canonicalArgs.latitude;
      out.lng = canonicalArgs.longitude;
    } else {
      out.latitude = canonicalArgs.latitude;
      out.longitude = canonicalArgs.longitude;
    }
  }

  return out;
}

/**
 * Classifies remote errors safely without leaking raw SDK stacks, headers, or tokens.
 */
export function classifyRemoteError(err, retryAfterHeader = null) {
  const status = err?.code || err?.status || err?.response?.status || null;
  const msg = String(err?.message || '').toLowerCase();

  if (status === 419) return {status:401,code:'SESSION_REVOKED',message:'Swiggy session revoked. Please reconnect.'};
  if (status === 401 || status === -32001 || msg.includes('401') || msg.includes('unauthorized')) {
    return { status: 401, code: 'AUTH_REQUIRED', message: 'Swiggy authorization expired or is missing. Reconnect in Operator.' };
  }
  if (status === 403 || msg.includes('403') || msg.includes('forbidden')) {
    return { status: 403, code: 'ACCESS_DENIED', message: 'Swiggy denied access to this Food MCP endpoint. Check account/staging approval.' };
  }
  if (status === 429 || msg.includes('429') || msg.includes('rate limit')) {
    const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : null;
    return {
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSec: Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec : null,
      message: Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? `Rate limited by upstream MCP server. Retry after ${retryAfterSec}s.`
        : 'Rate limited by upstream MCP server. Please wait before retrying.',
    };
  }
  if (err?.name === 'AbortError' || msg.includes('timeout') || msg.includes('timed out')) {
    return { status: 504, code: 'UPSTREAM_TIMEOUT', message: 'Upstream Food MCP request timed out.' };
  }
  if (msg.includes('fetch failed') || msg.includes('enotfound') || msg.includes('econnrefused') || msg.includes('network')) {
    return { status: 503, code: 'UPSTREAM_OFFLINE', message: 'Could not reach the remote Food MCP server. Check connectivity or use local examples.' };
  }
  return { status: 502, code: 'UPSTREAM_ERROR', message: 'Remote Food MCP request failed. Use local examples to continue.' };
}

/**
 * Remote Streamable HTTP MCP client wrapper with:
 * - strict HTTPS endpoint allowlist enforcement
 * - strict 3-tool read-only allowlist enforcement
 * - single bounded refresh retry on 401/419 (never loops!)
 * - timeout via AbortController
 * - injectable transportFactory for isolated fake-transport tests
 */
export function createRemoteMcpClient({
  config,
  oauthManager,
  transportFactory = null,
  fetchImpl = globalThis.fetch,
  endpointAllowedFn = isOfficialEndpointAllowed,
}) {
  let retryAt = 0;
  let channel;
  async function close(){
    const previous=channel;
    channel=null;
    if(previous) await previous.client.close().catch(()=>{});
  }

  async function withClient({ sessionId }, fn) {
    if (!endpointAllowedFn(config.mcpUrl, config.foodProvider)) {
      const err = new Error('Endpoint host rejected by allowlist.');
      err.code = 'ENDPOINT_NOT_ALLOWED';
      throw err;
    }

    const tokenResult = await oauthManager.getValidAccessToken(sessionId);
    if (!tokenResult.ok) {
      const err = new Error(tokenResult.message);
      err.code = tokenResult.code === 'REFRESH_NETWORK_ERROR' ? 503 : 401;
      throw err;
    }

    const buildTransport = (accessToken) => {
      if (transportFactory) {
        return transportFactory({ url: config.mcpUrl, accessToken, timeoutMs: config.timeoutMs });
      }
      return new StreamableHTTPClientTransport(new URL(config.mcpUrl), {
        requestInit: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
        fetch: async (url, init) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), config.timeoutMs);
          try {
            const response = await fetchImpl(url, {
              ...init,
              redirect: 'error',
              signal: init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal,
            });
            if (response.status === 429) {
              const err = new Error('429 Rate limited');
              err.status = 429;
              const wait = response.headers.get('retry-after');
              const seconds = Number(wait) || Math.ceil((Date.parse(wait) - Date.now())/1000);
              err.retryAfter = Number.isFinite(seconds) && seconds > 0 ? seconds : 5;
              retryAt = Date.now() + 1000*err.retryAfter;
              throw err;
            }
            return response;
          } finally {
            clearTimeout(timer);
          }
        },
      });
    };

    let retriedAuth = false;
    let currentToken = tokenResult.accessToken;
    while (true) {
      if(channel && (channel.sessionId!==sessionId || channel.token!==currentToken)) await close();
      const client = channel?.client || new Client({ name: 'mess-plus-remote-client', version: '0.1.0' }, { capabilities: {} });
      try {
        if(channel) return await fn(channel);
        const transport=buildTransport(currentToken);
        const options = {timeout:config.timeoutMs};
        await client.connect(transport, options);
        const toolSchemaCache = new Map();
        const available = [];
        let cursor;
        for(let page=0;page<10;page++){
          const toolsRes = await client.listTools(cursor ? {cursor} : {}, options);
          for (const t of toolsRes?.tools || []) {
            if (ALLOWED_SET.has(t.name)) {
              available.push(t.name);
              toolSchemaCache.set(t.name, t.inputSchema || {});
            }
          }
          cursor = toolsRes.nextCursor;
          if (!cursor || toolSchemaCache.size === ALLOWED_SET.size) break;
        }
        oauthManager.markCapabilityVerified(sessionId, toolSchemaCache.size === ALLOWED_SET.size);
        channel={client,sessionId,token:currentToken,availableTools:available,toolSchemaCache};
        return await fn(channel);
      } catch (err) {
        if(channel?.client===client) channel=null;
        await client.close().catch(()=>{});
        const classified = classifyRemoteError(err, err?.retryAfter);
        if (classified.code === 'AUTH_REQUIRED' && !retriedAuth) {
          retriedAuth = true;
          const refreshed = await oauthManager.refreshSessionToken(sessionId);
          if (refreshed.ok) {
            currentToken = refreshed.accessToken;
            continue;
          }
        }
        if (classified.status === 401) {
          oauthManager.disconnect(sessionId);
        }
        throw err;
      }
    }
  }

  async function callAllowedTool({ sessionId, toolName, canonicalArgs }) {
    if (!ALLOWED_SET.has(toolName)) {
      return {
        ok: false,
        status: 403,
        code: 'TOOL_NOT_ALLOWED',
        message: `Tool "${toolName}" is blocked. Only read-only food discovery tools are permitted.`,
      };
    }

    let invoked=false;
    try {
      if (retryAt>Date.now()) return {ok:false,invoked,...classifyRemoteError({status:429},Math.ceil((retryAt-Date.now())/1000))};
      const result = await withClient({ sessionId }, async ({ client, availableTools, toolSchemaCache }) => {
        if (!availableTools.includes(toolName)) {
          const e = new Error(`Tool ${toolName} not advertised by remote server.`);
          e.code = 'TOOL_UNAVAILABLE';
          throw e;
        }
        const adapted = adaptArgumentsToSchema(toolName, canonicalArgs, toolSchemaCache.get(toolName));
        invoked=true;
        return client.callTool({ name: toolName, arguments: adapted }, undefined, {timeout:config.timeoutMs});
      });
      return { ok: true, result };
    } catch (err) {
      if (err?.code === 'ENDPOINT_NOT_ALLOWED') {
        return { ok: false, invoked, status: 400, code: 'ENDPOINT_NOT_ALLOWED', message: 'Configured remote endpoint is not on the official HTTPS allowlist.' };
      }
      if (err?.code === 'TOOL_UNAVAILABLE' || err?.code === 'SCHEMA_MISMATCH') {
        return { ok: false, invoked, status: 502, code: 'TOOL_UNAVAILABLE', message: err.message };
      }
      const classified = classifyRemoteError(err, err?.retryAfter);
      return { ok: false, invoked, ...classified };
    }
  }

  return {
    callAllowedTool, close,
    checkCapabilities: async ({ sessionId }) => {
      try {
        const availableTools = await withClient({ sessionId }, async ({ availableTools: list }) => list);
        return { ok: true, availableTools };
      } catch (err) {
        return { ok: false, ...classifyRemoteError(err, err?.retryAfter) };
      }
    },
  };
}