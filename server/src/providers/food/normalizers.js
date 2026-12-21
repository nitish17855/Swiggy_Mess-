import { normalizeRetailPrice } from '../../domain/money.js';

/**
 * Extracts a structured JSON payload from an MCP CallToolResult without ever scraping prose.
 * Order:
 *  1) Check isError === true -> return error object
 *  2) Prefer result.structuredContent (either direct payload or { success/ok, data } envelope)
 *  3) Fallback: parse JSON object from first text block ONLY when structuredContent is absent
 */
export function extractToolPayload(rawResult) {
  if (!rawResult || typeof rawResult !== 'object') {
    return { ok: false, code: 'MALFORMED_RESULT', message: 'Upstream returned an empty or malformed tool result.' };
  }

  if (rawResult.isError === true) {
    return {
      ok: false,
      code: 'TOOL_ERROR',
      message: 'The Food tool returned an error. Check the selection and retry.',
    };
  }

  let candidate = null;
  if (rawResult.structuredContent != null && Object.keys(rawResult.structuredContent).length) {
    if (typeof rawResult.structuredContent !== 'object' || Array.isArray(rawResult.structuredContent)) {
      return { ok: false, code: 'SCHEMA_MISMATCH', message: 'structuredContent was not an object.' };
    }
    candidate = rawResult.structuredContent;
  } else {
    const text = extractFirstText(rawResult);
    if (!text) {
      return { ok: false, code: 'EMPTY_RESULT', message: 'Tool result contained no structured payload.' };
    }
    const trimmed = text.trim();
    if (!trimmed.startsWith('{')) {
      return { ok: false, code: 'NON_JSON_TEXT', message: 'Tool returned plain text instead of structured JSON data.' };
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, code: 'SCHEMA_MISMATCH', message: 'Parsed JSON payload was not an object.' };
      }
      candidate = parsed;
    } catch {
      return { ok: false, code: 'MALFORMED_JSON', message: 'Tool returned invalid JSON text.' };
    }
  }

  // Handle application-level error envelopes
  if (candidate.success === false || candidate.ok === false) {
    return {
      ok: false,
      code: 'APPLICATION_ERROR',
      message: 'The Food provider could not complete this search. Try another kitchen or retry.',
    };
  }

  const payload =
    candidate.data && typeof candidate.data === 'object' && !Array.isArray(candidate.data)
      ? candidate.data
      : candidate;

  return { ok: true, payload };
}

function extractFirstText(rawResult) {
  if (!Array.isArray(rawResult.content)) return '';
  const textBlock = rawResult.content.find((b) => b && b.type === 'text' && typeof b.text === 'string');
  return textBlock ? textBlock.text : '';
}

export function normalizeStock(value) {
  if (value === true || value === 1 || value === '1') return 'available';
  if (value === false || value === 0 || value === '0') return 'unavailable';
  return 'unverified';
}

export function normalizeVeg(value) {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  return null;
}

export function normalizeAvailabilityStatus(value) {
  if (typeof value !== 'string') return 'UNVERIFIED';
  const upper = value.trim().toUpperCase();
  if (upper === 'OPEN') return 'OPEN';
  if (upper === 'CLOSED') return 'CLOSED';
  if (upper === 'UNAVAILABLE') return 'UNAVAILABLE';
  return 'UNVERIFIED';
}

function foodImage(value){
  try{
    const url=new URL(value);
    if(url.protocol==='https:' && /(^|\.)swiggy\.com$/.test(url.hostname) && !url.username && !url.password) return url.href;
  }catch { /* Optional images */ }
  return null;
}

function toSafeOpaqueId(value) {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function toSafeString(value, maxLen = 140) {
  if (typeof value !== 'string') return null;
  const s = value.replace(/[\r\n\t]+/g, ' ').trim();
  if (!s) return null;
  return s.length > maxLen ? `${s.slice(0, maxLen - 3)}...` : s;
}

export function normalizeRestaurants(payload) {
  const list = Array.isArray(payload?.restaurants) ? payload.restaurants : null;
  if (!list) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: 'Expected restaurants array in tool payload.' };
  }

  const restaurants = list
    .filter((r) => r && typeof r === 'object')
    .map((r) => {
      const id = toSafeOpaqueId(r.id);
      const name = toSafeString(r.name, 100) || 'Unnamed restaurant';
      const status = normalizeAvailabilityStatus(r.availabilityStatus ?? r.status);
      const etaMinutes =
        typeof r.deliveryTimeMinutes === 'number' && Number.isFinite(r.deliveryTimeMinutes)
          ? Math.round(r.deliveryTimeMinutes)
          : null;
      const etaRange = toSafeString(r.deliveryTimeRange, 40);
      const distanceKm =
        typeof r.distanceKm === 'number' && Number.isFinite(r.distanceKm) && r.distanceKm >= 0
          ? Number(r.distanceKm.toFixed(1))
          : null;
      const avgRating =
        typeof r.avgRating === 'number' && Number.isFinite(r.avgRating)
          ? Number(r.avgRating.toFixed(1))
          : null;
      const cuisines = Array.isArray(r.cuisines)
        ? r.cuisines.map((c) => toSafeString(c, 40)).filter(Boolean).slice(0, 6)
        : [];

      return {
        id,
        name,
        cuisines, imageUrl:foodImage(r.imageUrl),
        areaName: toSafeString(r.areaName, 80),
        avgRating,
        distanceKm,
        deliveryTimeMinutes: etaMinutes,
        deliveryTimeRange: etaRange,
        availabilityStatus: status,
        nextOpenTime: toSafeString(r.nextOpenTime, 60),
        selectable: Boolean(id && toSafeString(r.name,100)) && status === 'OPEN',
      };
    });

  const raw=payload.nextOffset;
  const offset=typeof raw==='string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  const nextOffset=Number.isSafeInteger(offset) && offset>0 && payload.hasMore!==false ? offset : null;
  return { ok: true, restaurants, nextOffset };
}

function normalizeMenuItem(raw, restaurant, priceUnit) {
  if (!raw || typeof raw !== 'object') return null;
  const id = toSafeOpaqueId(raw.id ?? raw.menu_item_id);
  const name = toSafeString(raw.name, 120) || 'Unnamed item';
  const retail = normalizeRetailPrice({
    rawPrice: typeof raw.price === 'number' ? raw.price : null,
    priceUnit,
  });
  return {
    id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    name,
    // Do not propagate unsupported health/nutrition claims from untrusted descriptions.
    retailPriceVerified: retail.verified,
    retailPricePaise: retail.paise,
    retailPriceDisplay: retail.label,
    priceUnit: retail.unit,
    imageUrl:foodImage(raw.imageUrl), isVeg: normalizeVeg(raw.isVeg),
    inStock: normalizeStock(raw.inStock),
    hasVariants: Boolean(raw.hasVariants || raw.variations || raw.variantsV2),
  };
}

export function normalizeRestaurantMenu(payload, { expectedRestaurantId, priceUnit = 'unknown' }) {
  const restRaw = payload?.restaurant;
  const restId = toSafeOpaqueId(restRaw?.id);
  if (!restId) return {ok:false,code:'MISSING_RESTAURANT_ID',message:'Menu identity could not be verified.'};
  const deliveryTime = restRaw.deliveryTime ?? restRaw.deliveryTimeMinutes;
  const restaurant = {
    id: restId,
    name: toSafeString(restRaw?.name, 100) || 'Selected kitchen',
    availabilityStatus: restRaw.isOpen === false ? 'CLOSED' :
      normalizeAvailabilityStatus(restRaw.availabilityStatus ?? (restRaw.isOpen === true ? 'OPEN' : null)),
    distanceKm:
      typeof restRaw?.distanceKm === 'number' && Number.isFinite(restRaw.distanceKm)
        ? Number(restRaw.distanceKm.toFixed(1))
        : null,
    deliveryTimeMinutes: Number.isFinite(deliveryTime) ? Math.round(deliveryTime) : null,
  };

  if (expectedRestaurantId && restaurant.id && restaurant.id !== expectedRestaurantId) {
    return {
      ok: false,
      code: 'RESTAURANT_MISMATCH',
      message: 'Menu response did not match the selected restaurant.',
    };
  }

  if (restaurant.availabilityStatus === 'CLOSED' || restaurant.availabilityStatus === 'UNAVAILABLE') {
    return {
      ok: false,
      code: 'RESTAURANT_CLOSED',
      message: `${restaurant.name} is currently ${restaurant.availabilityStatus.toLowerCase()}. Selection cleared.`,
    };
  }

  const rawCategories = Array.isArray(payload?.categories) ? payload.categories : null;
  if (!rawCategories) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: 'Expected categories array in menu payload.' };
  }

  const categories = rawCategories
    .filter((c) => c && typeof c === 'object')
    .map((cat) => {
      const items = (Array.isArray(cat.items) ? cat.items : [])
        .map((it) => normalizeMenuItem(it, restaurant, priceUnit))
        .filter(Boolean);
      const subcategories = (Array.isArray(cat.subcategories) ? cat.subcategories : [])
        .filter((s) => s && typeof s === 'object')
        .map((sub) => ({
          id: toSafeOpaqueId(sub.categoryId ?? sub.id) || toSafeString(sub.title ?? sub.name, 60) || 'sub',
          name: toSafeString(sub.title ?? sub.name, 80) || 'More items',
          hasMoreItems: sub.hasMoreItems === true || sub.totalItems > (sub.items?.length || 0),
          items: (Array.isArray(sub.items) ? sub.items : [])
            .map((it) => normalizeMenuItem(it, restaurant, priceUnit))
            .filter(Boolean),
        }));
      return {
        id: toSafeOpaqueId(cat.categoryId ?? cat.id) || toSafeString(cat.title ?? cat.name, 60) || 'cat',
        name: toSafeString(cat.title ?? cat.name, 80) || 'Menu',
        hasMoreItems: cat.hasMoreItems === true || cat.totalItems > items.length || cat.totalSubcategories > subcategories.length,
        items,
        subcategories,
      };
    });

  return {
    ok: true,
    restaurant,
    categories,
    pagination: {
      page: Number.isInteger(payload.page) ? payload.page : 1,
      pageSize: Number.isInteger(payload.pageSize) ? payload.pageSize : 5,
      hasMore: Boolean(payload.hasMore),
      totalCategories: Number.isInteger(payload.totalCategories) ? payload.totalCategories : categories.length,
    },
  };
}

export function normalizeSearchMenuItems(payload, { expectedRestaurantId, priceUnit = 'unknown' }) {
  if (payload?.restaurantIdOfAddedItem != null && String(payload.restaurantIdOfAddedItem)!==expectedRestaurantId) {
    return {ok:false,code:'RESTAURANT_MISMATCH',message:'Dish scope did not match the selected kitchen.'};
  }
  const rawItems = Array.isArray(payload?.items) ? payload.items : null;
  if (!rawItems) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: 'Expected items array in search_menu payload.' };
  }

  const items = [];
  const rejectedCount = { wrongRestaurant: 0, missingId: 0 };

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const id = toSafeOpaqueId(raw.menu_item_id ?? raw.id);
    const restaurantId = raw.restaurant_id!=null && raw.restaurantId!=null && String(raw.restaurant_id)!==String(raw.restaurantId)
      ? '' : toSafeOpaqueId(raw.restaurant_id ?? raw.restaurantId ?? payload.restaurantIdOfAddedItem);
    const restaurantName = toSafeString(raw.restaurant_name ?? raw.restaurantName, 100) || 'Unknown kitchen';
    const name = toSafeString(raw.name, 120) || 'Unnamed dish';

    if (!id) rejectedCount.missingId += 1;
    if (expectedRestaurantId && restaurantId !== expectedRestaurantId) {
      rejectedCount.wrongRestaurant += 1;
    }

    const retail = normalizeRetailPrice({
      rawPrice: typeof raw.price === 'number' ? raw.price : null,
      priceUnit,
    });

    items.push({
      id,
      restaurantId,
      restaurantName,
      name,
      retailPriceVerified: retail.verified,
      retailPricePaise: retail.paise,
      retailPriceDisplay: retail.label,
      priceUnit: retail.unit,
      imageUrl:foodImage(raw.imageUrl), isVeg: normalizeVeg(raw.isVeg),
      inStock: normalizeStock(raw.inStock),
      hasVariants: Boolean(raw.hasVariants || raw.variations || raw.variantsV2),
      variantNote: (raw.hasVariants || raw.variations || raw.variantsV2)
        ? 'Item has variants; base price only, serving size unspecified.'
        : null,
    });
  }

  const nextOffset =
    typeof payload.nextOffset === 'number' && Number.isInteger(payload.nextOffset) && payload.nextOffset > 0
      ? payload.nextOffset
      : null;

  return {
    ok: true,
    items,
    nextOffset,
    hasMore: payload.hasMore !== false && nextOffset !== null,
    rejectedCount,
  };
}