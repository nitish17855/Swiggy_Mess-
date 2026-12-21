// Single authoritative domain configuration for Mess+.
// All values below are fictional, illustrative defaults for a local demonstration —
// NOT verified operational data, confirmed restaurant terms, or research results.

export const APP_META = Object.freeze({
  name: 'Mess+',
  tagline: 'Keep the rice. Change the curry.',
  subtitle: 'Student Rewards · Campus dinner',
  statusBadge: 'Student concept · Simulated checkout',
  campusTermsNotice: 'Campus terms and payment simulated',
  productSentence:
    'A hostel resident can add one restaurant side to the mess dinner they already have, pay individually and collect their own sealed portion from one shared campus drop.',
});

export const VENUE = Object.freeze({
  campus: 'NIT Jamshedpur',
  residence: 'Hostel H · example location',
  residenceShort: 'Hostel H',
  diningWindow: '7:30–8:30 PM IST',
  mealLabel: "Tonight's dinner",
  pickupPoint: 'Mess entrance · Counter A',
  pickupNote: 'proposed',
  pickupWindow: '7:20–7:40 PM IST',
  serviceDate: '2026-12-21',
  timeZone: 'Asia/Kolkata',
});

export const SCHEDULE = Object.freeze({
  initialIso: '2026-12-21T18:20:00+05:30',
  cutoffIso: '2026-12-21T18:30:00+05:30',
  kitchenStartIso: '2026-12-21T18:35:00+05:30',
  kitchenPackedIso: '2026-12-21T19:05:00+05:30',
  handoffIso: '2026-12-21T19:20:00+05:30',
  pickupEndIso: '2026-12-21T19:40:00+05:30',
  cutoffDisplay: '6:30 PM',
  kitchenStartDisplay: '6:35 PM',
  kitchenPackedDisplay: '7:05 PM',
  handoffDisplay: '7:20 PM',
  pickupWindowDisplay: '7:20–7:40 PM IST',
});

export const MONEY = Object.freeze({
  currency: 'INR',
  campusPricePaise: 5900,
  kitchenPayoutPaise: 4300,
  otherVariableCostPaise: 600,
  sharedTripAndHandoffPaise: 12000,
  mockRetailPricePaise: 7500,
});

export const BATCH_RULES = Object.freeze({
  minimum: 15,
  capacity: 20,
  defaultOthers: 14,
  missedMinOthers: 13,
  finalPortionOthers: 19,
  soldOutOthers: 20,
  quantityPerStudent: 1,
});

export const FEATURED_STUDENT = Object.freeze({
  id: 'demo-student-aarav',
  label: 'Aarav',
  note: 'demo student · no personal identifiers or login',
});

export const MESS_MENUS = Object.freeze({
  default: Object.freeze([
    'Steamed rice',
    'Dal tadka',
    'Lauki sabzi',
    'Two rotis',
  ]),
  noSuitableSide: Object.freeze([
    'Steamed rice',
    'Dal tadka',
    'Chana masala',
    'Matar paneer',
    'Rajma masala',
    'Two rotis',
  ]),
});

export const PILOT_RECIPE = Object.freeze({
  recipeKey: 'chana-masala',
  matchTokens: Object.freeze(['chana', 'chole']),
  name: 'Chana masala',
  portion: '125 g',
  dietLabel: 'Veg',
  spiceLabel: 'Medium spice',
  ingredients: 'Chickpeas, tomato, onion, ginger and spices. For demo only.',
  allergenNotice:
    'Example contents only. Actual allergens would require kitchen confirmation.',
  defaultKitchenId: 'demo-k1',
  defaultKitchenName: 'Campus Curry Co.',
  defaultKitchenNote: 'fictional demo kitchen',
  defaultSourceItemId: 'demo-c1',
  remoteConceptKitchenLabel: 'Example kitchen · concept terms',
  mockRetailNote: 'Serving size unspecified on example retail menu. No savings calculation.',
});

export const BATCH_STATES = Object.freeze({
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  PREPARING: 'PREPARING',
  PACKED: 'PACKED',
  IN_TRANSIT: 'IN_TRANSIT',
  AT_COUNTER: 'AT_COUNTER',
  COMPLETED: 'COMPLETED',
});

export const PAYMENT_STATES = Object.freeze({
  SIMULATED_PAID: 'SIMULATED_PAID',
  REFUND_PENDING: 'REFUND_PENDING',
  REFUNDED: 'REFUNDED',
});

export const FULFILMENT_STATES = Object.freeze({
  RESERVED: 'RESERVED',
  CANCELLED: 'CANCELLED',
  COLLECTED: 'COLLECTED',
});

export const SCENES = Object.freeze([
  {
    id: 'one-more',
    label: 'One more needed',
    description: '14 other residents paid. Aarav joins to hit 15.',
    priority: 1,
  },
  {
    id: 'missed-min',
    label: 'Missed minimum',
    description: '13 others paid. Join to 14, close window, see simulated refund.',
    priority: 2,
  },
  {
    id: 'plan-dinner',
    label: 'Plan dinner',
    description: 'Blank draft with zero payments for the Operator discovery flow.',
    priority: 3,
  },
  {
    id: 'final-portion',
    label: 'Final portion',
    description: '19 others paid. Next reservation takes the 20th and final spot.',
    priority: 4,
  },
  {
    id: 'sold-out',
    label: 'Sold out',
    description: '20 of 20 spots filled. Mess-only remains available.',
    priority: 5,
  },
  {
    id: 'ready-to-collect',
    label: 'Ready to collect',
    description: '15 paid incl. Aarav, handed off at Counter A, zero redeemed.',
    priority: 6,
  },
  {
    id: 'no-suitable-side',
    label: 'No suitable side',
    description: 'Menu already includes chana, rajma and paneer. No batch offered.',
    priority: 7,
  },
  {
    id: 'discovery-unavailable',
    label: 'Discovery unavailable',
    description: 'Operator lookup fails deterministically; active paid batch preserved.',
    priority: 8,
  },
]);

export const SCENE_IDS = new Set(SCENES.map((s) => s.id));

export const ALLOWED_MCP_TOOLS = Object.freeze([
  'search_restaurants',
  'get_restaurant_menu',
  'search_menu',
]);

export const SOURCE_LABELS = Object.freeze({
  mock: 'Local MCP simulator · sample menu',
  mockFallback: 'Fixture data · MCP transport unavailable',
  staging: 'Staging · seeded data',
  live: 'Live menu discovery',
});

export const SHORT_SOURCE_LABELS = Object.freeze({
  mock: 'Simulator',
  staging: 'Staging · seeded data',
  live: 'Live menu discovery',
});

// Fictional synthetic coordinates used ONLY inside the local fixture simulator.
// Never forwarded to staging or live adapters.
export const SYNTHETIC_MOCK_LOCATION = Object.freeze({
  latitude: 0,
  longitude: 0,
  isSyntheticTestData: true,
});

// Private survey facts for presenter notes / docs ONLY (never displayed as UI marketing stats).
export const PRESENTER_COPY = Object.freeze({
  defaultSearchQuery: 'North Indian',
  defaultDishQuery: 'chana masala',
  refundRule:
    'Everyone pays separately. If fewer than 15 join by 6:30 PM, your ₹59 is refunded.',
  noGroupNote: 'One hostel collection point. No friend recruitment or shared bill.',
  messOnlyConfirmation: 'Your dinner stays as it is · ₹0 extra',
  demoPaymentNotice: 'Demo payment · No money will move',
});