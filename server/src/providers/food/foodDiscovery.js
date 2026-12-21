import crypto from 'node:crypto';
import { OFFICIAL_ENDPOINTS } from '../../config/env.js';
import { evaluateDishPairing, recipeFor } from '../../domain/pairing.js';
import {
  ALLOWED_MCP_TOOLS,
  SHORT_SOURCE_LABELS,
  SOURCE_LABELS,
  SYNTHETIC_MOCK_LOCATION,
} from '../../config/defaults.js';
import {
  FIXTURE_MENUS,
  FIXTURE_RESTAURANTS,
  SIMULATOR_PRICE_UNIT,
  flattenFixtureMenuItems,
} from '../../domain/fixtures.js';
import {
  extractToolPayload,
  normalizeRestaurantMenu,
  normalizeRestaurants,
  normalizeSearchMenuItems,
} from './normalizers.js';
import { createLocalMcpSimulator } from './localMcpServer.js';
import { createOAuthManager } from './oauthManager.js';
import { createRemoteMcpClient } from './remoteMcpClient.js';

const MAX_INSPECTOR_LOGS = 25;
const ALLOWED_SET = new Set(ALLOWED_MCP_TOOLS);

/**
 * Unified FoodDiscovery service consumed by Express routes.
 * Keeps mock (genuine local MCP SDK simulator), staging, and live cleanly separated.
 * Zero external requests in mock mode. No silent fallback that disguises fixtures as live!
 */
export function createFoodDiscoveryService({
  config,
  store,
  localSimulatorFactory = createLocalMcpSimulator,
  oauthManager: injectedOAuth = null,
  remoteClient: injectedRemote = null,
}) {
  const initialConfig=config;
  let activeMode = config.foodProvider; // 'mock' | 'staging' | 'live'
  let localSimPromise = null;
  let localTransportAvailable = true;
  let advertisedLocalTools = [];
  const inspectorLog = [];
  const contexts = new Map();

  let oauthManager = injectedOAuth || createOAuthManager({ config });
  let remoteClient = injectedRemote || createRemoteMcpClient({ config, oauthManager });

  function recordInspector({ owner, source, tool, durationMs, ok, resultCount, invoked, note = null }) {
    inspectorLog.unshift({
      id: `log-${crypto.randomBytes(4).toString('hex')}`,
      at: new Date().toISOString(),
      source,
      tool,
      invoked,
      owner,
      redactedArgs: { location: '[redacted]' },
      durationMs: Math.round(durationMs),
      ok,
      resultCount: typeof resultCount === 'number' ? resultCount : null,
      note,
    });
    if (inspectorLog.length > MAX_INSPECTOR_LOGS) {
      inspectorLog.length = MAX_INSPECTOR_LOGS;
    }
  }

  async function ensureLocalSimulator() {
    if (!localSimPromise) {
      localSimPromise = localSimulatorFactory()
        .then(async (sim) => {
          const listed = await sim.listTools();
          advertisedLocalTools = (listed?.tools || [])
            .map((t) => t.name)
            .filter((name) => ALLOWED_SET.has(name));
          localTransportAvailable = true;
          return sim;
        })
        .catch(() => {
          localTransportAvailable = false;
          advertisedLocalTools = [];
          return null;
        });
    }
    return localSimPromise;
  }

  function currentSourceLabel() {
    if (activeMode === 'mock') {
      return localTransportAvailable ? SOURCE_LABELS.mock : SOURCE_LABELS.mockFallback;
    }
    return SOURCE_LABELS[activeMode] || SOURCE_LABELS.mock;
  }

  function currentShortSourceLabel() {
    if (activeMode === 'mock' && !localTransportAvailable) return 'Fixture data';
    return SHORT_SOURCE_LABELS[activeMode] || SHORT_SOURCE_LABELS.mock;
  }

  function currentPriceUnit() {
    return activeMode === 'mock' ? SIMULATOR_PRICE_UNIT : config.remotePriceUnit;
  }

  // Fallback purely for environments where local MCP SDK transport cannot initialize.
  function runDirectFixtureFallback(toolName, args) {
    if (toolName === 'search_restaurants') {
      const q = String(args.query || '').toLowerCase();
      const matched = FIXTURE_RESTAURANTS.filter(
        (r) =>
          q === 'all' ||
          r.name.toLowerCase().includes(q) ||
          r.cuisines.some((c) => c.toLowerCase().includes(q))
      );
      return {
        structuredContent: {
          success: true,
          source: 'fixture-fallback',
          priceUnit: SIMULATOR_PRICE_UNIT,
          data: { restaurants: matched },
        },
      };
    }
    if (toolName === 'get_restaurant_menu') {
      const rest = FIXTURE_RESTAURANTS.find((r) => r.id === args.restaurantId);
      const menu = FIXTURE_MENUS[args.restaurantId];
      if (!rest || !menu) {
        return { isError: true, content: [{ type: 'text', text: 'Restaurant not found.' }] };
      }
      return {
        structuredContent: {
          success: true,
          source: 'fixture-fallback',
          priceUnit: SIMULATOR_PRICE_UNIT,
          data: {
            restaurant: menu.restaurant,
            categories: menu.categories,
            page: args.page || 1,
            pageSize: args.pageSize || 5,
            hasMore: false,
            totalCategories: menu.categories.length,
          },
        },
      };
    }
    if (toolName === 'search_menu') {
      const q = String(args.query || '').toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      const items = flattenFixtureMenuItems(args.restaurantIdOfAddedItem).filter((it) => {
        if (args.vegFilter === 1 && it.isVeg !== true) return false;
        return tokens.every((t) => it.name.toLowerCase().includes(t));
      });
      return {
        structuredContent: {
          success: true,
          source: 'fixture-fallback',
          priceUnit: SIMULATOR_PRICE_UNIT,
          data: { items, nextOffset: null },
        },
      };
    }
    return { isError: true, content: [{ type: 'text', text: 'Unsupported tool.' }] };
  }

  // The mock scene is shared across tabs. Remote selection chains belong to one OAuth session.
  const ownerOf = sessionId => activeMode === 'mock' ? 'local' : sessionId;
  function contextFor(sessionId) {
    const owner = ownerOf(sessionId);
    const {generation, messItems} = store.getRawState();
    let ctx = contexts.get(owner);
    if (!ctx || ctx.generation !== generation || ctx.messItems !== messItems) {
      if (ctx) resetSession(sessionId);
      ctx = {owner, generation, messItems, restaurants: new Map(), menu: null, pending: false};
      contexts.set(owner,ctx);
      if (contexts.size > 50) contexts.delete(contexts.keys().next().value);
    }
    return ctx;
  }

  function getInspectorLog(sessionId) {
    const {owner}=contextFor(sessionId);
    return inspectorLog.filter(e => e.owner === owner)
      .map(({owner:_owner, ...entry}) => entry);
  }

  async function getStatus({sessionId} = {}) {
    const local = activeMode === 'mock';
    if (local) await ensureLocalSimulator();
    const connected = local ? localTransportAvailable : oauthManager.isConnected(sessionId);
    const verified = local ? connected : connected && oauthManager.isVerified(sessionId);
    const discoveryFault = Boolean(store.getRawState().discoveryFault);
    const log = getInspectorLog(sessionId);
    const last = log[0];
    const successful = connected && last?.ok && !discoveryFault;
    const sourceLabel = local || successful ? currentSourceLabel() : activeMode==='live' ? 'Production · unverified' : 'Staging · unverified';
    return {
      sourceMode:activeMode, configuredMode:config.foodProvider, sourceLabel,
      canEnableSwiggy:true, locationLabel:(config.manualLive || config).locationLabel,
      shortSourceLabel:local || successful ? currentShortSourceLabel() : sourceLabel,
      transport: local ? (connected ? 'in-memory-mcp-sdk' : 'direct-fixture-fallback') : 'streamable-http-mcp',
      localTransportAvailable:local && localTransportAvailable, connected, verified, discoveryFault, lastSuccess:Boolean(successful),
      remoteConfigured:config.remoteReadyForAuth, remoteIssues:config.remoteIssues,
      configErrors:config.configErrors, priceUnit:currentPriceUnit(),
      allowedTools:[...ALLOWED_MCP_TOOLS], advertisedTools:local ? advertisedLocalTools : verified ? [...ALLOWED_MCP_TOOLS] : [],
      mcpEndpointLabel:local ? (connected?'In-memory simulator':'Fixture data') : OFFICIAL_ENDPOINTS[activeMode],
      redirectUri:config.redirectUriValid ? config.redirectUri : null, campusTermsNotice:'Campus terms and payment simulated',
    };
  }

  const fail = (status,code,message) => ({ok:false,status,code,message});
  const stale = () => fail(409,'SELECTION_EXPIRED','The selection changed. Find kitchens again.');

  async function run(sessionId,tool,args,normalize) {
    const ctx=contextFor(sessionId);
    const mode=activeMode;
    if (!ALLOWED_SET.has(tool)) return fail(403,'TOOL_NOT_ALLOWED','Discovery tool unavailable.');
    if (ctx.pending) return fail(409,'SEARCH_BUSY','Another search is in progress.');
    if (store.getRawState().discoveryFault) return fail(503,'DISCOVERY_UNAVAILABLE','Discovery is unavailable in this scene. Restore the connection and retry.');
    if (mode!=='mock') {
      if (!config.remoteReadyForAuth) return fail(503,'REMOTE_CONFIG_INCOMPLETE',config.remoteIssues.join(' '));
      if (!oauthManager.isConnected(sessionId)) return fail(401,'NOT_CONNECTED','Connect Swiggy to search.');
    }
    ctx.pending=true;
    const start=performance.now();
    let result;
    try {
      let raw;
      if (mode==='mock') {
        const sim=await ensureLocalSimulator();
        const params={...args,latitude:SYNTHETIC_MOCK_LOCATION.latitude,longitude:SYNTHETIC_MOCK_LOCATION.longitude};
        if (tool==='search_menu') {
          params.restaurantIdOfAddedItem=params.restaurantId;
          params.vegFilter=1;
          delete params.restaurantId;
          delete params.vegOnly;
        }
        raw=sim ? await sim.callTool({name:tool,arguments:params}) : runDirectFixtureFallback(tool,params);
      } else {
        const call=await remoteClient.callAllowedTool({sessionId,toolName:tool,canonicalArgs:{...args,...config.location}});
        if (!call.ok) return result=call;
        raw=call.result;
      }
      if (activeMode!==mode || ctx!==contextFor(sessionId)) return result=stale();
      const extracted=extractToolPayload(raw);
      const normalized=extracted.ok ? normalize(extracted.payload) : extracted;
      if (!normalized.ok) return result=fail(normalized.code==='RESTAURANT_CLOSED'?409:502,normalized.code,normalized.message);
      const {ok:_ok,...data}=normalized;
      return result={ok:true,status:200,data:{...data,sourceMode:mode,sourceLabel:currentSourceLabel()}};
    } catch {
      return result=fail(502,'DISCOVERY_ERROR','Discovery could not complete. Please retry.');
    } finally {
      ctx.pending=false;
      if (contexts.get(ctx.owner)===ctx) {
        const data=result?.data;
        const count=data?.restaurants?.length ?? data?.items?.length ?? data?.categories?.reduce(
          (sum,c)=>sum+c.items.length+c.subcategories.reduce((n,s)=>n+s.items.length,0),0);
        recordInspector({owner:ctx.owner,source:mode==='live' && !result?.ok?'Production attempt':currentShortSourceLabel(),
          tool,invoked:result?.invoked!==false && !(mode==='mock' && !localTransportAvailable),durationMs:performance.now()-start,ok:Boolean(result?.ok),resultCount:count ?? null,note:result?.code});
      }
    }
  }

  async function searchRestaurants({sessionId,query,offset=0}) {
    const cleanQuery=String(query || '').trim();
    if (!cleanQuery) return fail(400,'EMPTY_QUERY','Enter a cuisine or restaurant name.');
    const ctx=contextFor(sessionId);
    if (offset && (ctx.query!==cleanQuery || ctx.nextOffset!==offset)) return stale();
    if (!ctx.pending) {
      ctx.query=cleanQuery;
      ctx.nextOffset=null;
      ctx.restaurants.clear();
      ctx.menu=null;
    }
    const result=await run(sessionId,'search_restaurants',{query:cleanQuery,...(offset?{offset}:{})},normalizeRestaurants);
    if (result.ok) {
      if (result.data.nextOffset<=offset) result.data.nextOffset=null;
      ctx.nextOffset=result.data.nextOffset;
      for (const r of result.data.restaurants) if (r.selectable) ctx.restaurants.set(r.id,r);
    }
    return result;
  }

  async function getRestaurantMenu({sessionId,restaurantId,page=1,pageSize=5}) {
    const ctx=contextFor(sessionId);
    const selected=ctx.restaurants.get(restaurantId);
    if (!selected) return fail(409,'RESTAURANT_NOT_OPEN','Select an open kitchen from the current results.');
    const prior=ctx.menu;
    if (!ctx.pending) ctx.menu=null;
    const result=await run(sessionId,'get_restaurant_menu',{restaurantId,page,pageSize},payload=>{
      const menu=normalizeRestaurantMenu(payload,{expectedRestaurantId:restaurantId,priceUnit:currentPriceUnit()});
      if (!menu.ok) return menu;
      // isOpen is optional on the compact menu. Only a prior explicit OPEN can supply it.
      if (menu.restaurant.availabilityStatus==='UNVERIFIED') {
        if (payload.restaurant.isOpen!=null || payload.restaurant.availabilityStatus!=null) {
          return fail(409,'RESTAURANT_NOT_OPEN','Kitchen status could not be confirmed.');
        }
        menu.restaurant.availabilityStatus=selected.availabilityStatus;
      }
      return menu;
    });
    if (!result.ok) {
      if (result.code==='RESTAURANT_CLOSED') ctx.restaurants.delete(restaurantId);
      return result;
    }
    const items=prior?.id===restaurantId && page>1 ? prior.items : new Map();
    for (const cat of result.data.categories) {
      for (const group of [cat,...cat.subcategories]) {
        for (const item of group.items) if (item.id) items.set(item.id,item);
      }
    }
    const {categories,pagination}=result.data;
    const complete=page===1 && !pagination.hasMore && pagination.totalCategories===categories.length &&
      categories.every(cat=>[cat,...cat.subcategories].every(group=>!group.hasMoreItems));
    ctx.menu={id:restaurantId,items,complete};
    return result;
  }

  async function searchMenu({sessionId,restaurantId,query,offset=0}) {
    const ctx=contextFor(sessionId);
    const selectedRestaurant=ctx.restaurants.get(restaurantId);
    if (!selectedRestaurant) return fail(409,'RESTAURANT_NOT_OPEN','Select an open kitchen first.');
    if (!query?.trim()) return fail(400,'EMPTY_QUERY','Enter a dish name.');
    // Older API clients send an explicitly selected ID straight from restaurant results.
    if (ctx.menu?.id!==restaurantId) {
      const menu=await getRestaurantMenu({sessionId,restaurantId});
      if (!menu.ok) return menu;
    }
    const args={restaurantId,query:query.trim(),vegOnly:true,...(offset>0?{nextOffset:offset}:{})};
    const result=await run(sessionId,'search_menu',args,payload=>
      normalizeSearchMenuItems(payload,{expectedRestaurantId:restaurantId,priceUnit:currentPriceUnit()}));
    if (!result.ok) return result;
    if (result.data.nextOffset<=offset) result.data.hasMore=false;
    const menu=ctx.menu;
    if (!menu || menu.id!==restaurantId) return stale();
    result.data.items=result.data.items.map(item=>{
      const sourceSelectionId='sel-'+crypto.randomBytes(12).toString('hex');
      const listed=menu.items.get(item.id);
      const pairing=evaluateDishPairing({dish:item,selectedRestaurant,messItems:ctx.messItems});
      const target=recipeFor(query);
      if (pairing.eligible && target && target.key!==pairing.recipeKey) {
        pairing.eligible=false;
        pairing.code='DIFFERENT_SIDE';
        pairing.reason='This result does not match the requested curry.';
      }
      // Browsing is paginated and capped. An omitted item can still have a scoped, verified search ID.
      if (!listed && menu.complete && pairing.eligible) {
        pairing.eligible=false;
        pairing.code='ITEM_NOT_ON_MENU';
        pairing.reason='This dish ID is absent from the full menu. Refresh this kitchen.';
      }
      if (listed && (listed.name.toLowerCase()!==item.name.toLowerCase() ||
          listed.inStock==='unavailable' || listed.isVeg===false)) {
        pairing.eligible=false;
        pairing.code='INCONSISTENT_MENU';
        pairing.reason='The menu and search disagree. Refresh this kitchen.';
      }
      if (pairing.eligible) {
        store.recordSeenSelection({sourceSelectionId,item,selectedRestaurant,owner:ctx.owner,
          menu,sourceMode:activeMode,sourceAttribution:currentShortSourceLabel(),
          sourceLabel:currentSourceLabel(),seenAt:Date.now()});
      }
      return {...item,restaurantName:item.restaurantId===restaurantId?selectedRestaurant.name:item.restaurantName,
        sourceSelectionId,pairing};
    });
    return result;
  }

  function selectionFor(sessionId,id) {
    const seen=store.getSeenSelection(id);
    const ctx=contextFor(sessionId);
    if (!seen || seen.owner!==ctx.owner || seen.menu!==ctx.menu || seen.sourceMode!==activeMode ||
        (activeMode!=='mock' && (!oauthManager.isConnected(sessionId) || Date.now()-seen.seenAt>300000))) return null;
    return seen;
  }

  function resetSession(sessionId) {
    const owner=ownerOf(sessionId);
    contexts.delete(owner);
    for(let i=inspectorLog.length-1;i>=0;i--) if(inspectorLog[i].owner===owner) inspectorLog.splice(i,1);
  }

  function switchMode(mode) {
    const changedSource=mode!==activeMode;
    if (changedSource) {
      contexts.clear();
      inspectorLog.length=0;
      store.clearDraftsOnSourceSwitch();
      activeMode=mode;
    }
    store.clearDiscoveryFault();
    return {sourceMode:activeMode,changedSource};
  }

  async function close() {
    oauthManager.clearAll();
    contexts.clear();
    const sim=await localSimPromise;
    await sim?.close();
  }
  return {
    getStatus, searchRestaurants, getRestaurantMenu, searchMenu, selectionFor,
    getInspectorLog, resetSession, close,
    get oauthManager(){return oauthManager;},
    get connectionConfig(){return config;},
    enableSwiggy(){
      const next=initialConfig.manualLive || initialConfig;
      if(!next.remoteReadyForAuth) return fail(400,'REMOTE_CONFIG_INCOMPLETE',next.remoteIssues.join(' '));
      if(config!==next){
        config=next;
        oauthManager=createOAuthManager({config});
        remoteClient=createRemoteMcpClient({config,oauthManager});
      }
      return {ok:true,data:switchMode(config.foodProvider)};
    },
    useLocalExamples:()=>switchMode('mock'),
    useConfiguredSource:()=>switchMode(config.foodProvider),
  };
}