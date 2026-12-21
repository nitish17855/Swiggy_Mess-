// Fictional local restaurant & menu fixture catalogue for the local MCP simulator.
// All names, IDs, prices, and stock values are illustrative demo data — NOT real Swiggy data.
// Explicit price unit: "rupees" (declared on simulator contract, never inferred by magnitude).

export const SIMULATOR_PRICE_UNIT = 'rupees';

export const FIXTURE_RESTAURANTS = Object.freeze([
  {
    id: 'demo-k1',
    name: 'Campus Curry Co.',
    cuisines: ['North Indian', 'Home Style'],
    areaName: 'Adityapur Market (example)',
    avgRating: 4.2,
    distanceKm: 1.2,
    deliveryTimeMinutes: 25,
    availabilityStatus: 'OPEN',
    nextOpenTime: null,
  },
  {
    id: 'demo-k2',
    name: 'Tiffin Lane',
    cuisines: ['North Indian', 'Thalis'],
    areaName: 'NIT Gate Road (example)',
    avgRating: 4.0,
    distanceKm: 1.9,
    deliveryTimeMinutes: 30,
    availabilityStatus: 'OPEN',
    nextOpenTime: null,
  },
  {
    id: 'demo-k3',
    name: 'Sunset Kitchen',
    cuisines: ['North Indian', 'Biryani'],
    areaName: 'Gamharia Crossing (example)',
    avgRating: 4.3,
    distanceKm: 2.4,
    deliveryTimeMinutes: null,
    availabilityStatus: 'CLOSED',
    nextOpenTime: 'Tomorrow 12:00 PM',
  },
]);

export const FIXTURE_MENUS = Object.freeze({
  'demo-k1': {
    restaurant: {
      id: 'demo-k1',
      name: 'Campus Curry Co.',
      availabilityStatus: 'OPEN',
      distanceKm: 1.2,
      deliveryTimeMinutes: 25,
    },
    categories: [
      {
        id: 'cat-curries',
        name: 'Curries & Gravies',
        items: [
          {
            id: 'demo-c1',
            name: 'Chana masala',
            description: 'Spiced chickpeas in onion-tomato gravy (example menu item, serving size unspecified).',
            price: 75,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
          {
            id: 'demo-d1',
            name: 'Dal tadka',
            description: 'Yellow lentils tempered with cumin and garlic (duplicate of mess plate).',
            price: 65,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
        ],
        subcategories: [
          {
            id: 'sub-paneer',
            name: 'Paneer Specials',
            items: [
              {
                id: 'demo-p1',
                name: 'Matar paneer',
                description: 'Cottage cheese and peas curry (out of stock in sample menu).',
                price: 110,
                isVeg: true,
                inStock: false,
                hasVariants: false,
              },
            ],
          },
          {
            id: 'sub-nonveg',
            name: 'Non-Veg Sides',
            items: [
              {
                id: 'demo-nv1',
                name: 'Egg curry',
                description: 'Boiled eggs in spicy gravy (excluded by veg rule).',
                price: 95,
                isVeg: false,
                inStock: true,
                hasVariants: false,
              },
            ],
          },
        ],
      },
      {
        id: 'cat-breads',
        name: 'Rice & Breads',
        items: [
          {
            id: 'demo-r1',
            name: 'Steamed jeera rice',
            description: 'Cumin rice (duplicate of mess plate).',
            price: 70,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
          {
            id: 'demo-b1',
            name: 'Tandoori roti',
            description: 'Whole wheat flatbread (duplicate of mess plate).',
            price: 20,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
        ],
        subcategories: [],
      },
    ],
  },
  'demo-k2': {
    restaurant: {
      id: 'demo-k2',
      name: 'Tiffin Lane',
      availabilityStatus: 'OPEN',
      distanceKm: 1.9,
      deliveryTimeMinutes: 30,
    },
    categories: [
      {
        id: 'cat-tiffin-curries',
        name: 'Daily Curries',
        items: [
          { id:'demo-k2-r1', name:'Rajma masala', isVeg:true, inStock:true },
          { id:'demo-k2-p1', name:'Paneer butter masala', isVeg:true, inStock:true },
          {
            id: 'demo-k2-d1',
            name: 'Dal fry',
            description: 'Tempered yellow dal (duplicate of mess plate).',
            price: 60,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
          {
            id: 'demo-k2-a1',
            name: 'Aloo gobhi',
            description: 'Dry potato and cauliflower sabzi (no pilot portion configured).',
            price: 75,
            isVeg: true,
            inStock: true,
            hasVariants: false,
          },
        ],
        subcategories: [],
      },
    ],
  },
});

// Used only by automated tests verifying missing optional fields handling.
export const MISSING_OPTIONAL_FIELDS_RESTAURANT_FIXTURE = Object.freeze({
  id: 'demo-k-minimal',
  name: 'Minimal Corner',
  availabilityStatus: 'OPEN',
});

export function flattenFixtureMenuItems(restaurantId) {
  const menu = FIXTURE_MENUS[restaurantId];
  if (!menu) return [];
  const items = [];
  for (const cat of menu.categories) {
    for (const item of cat.items || []) {
      items.push({
        menu_item_id: item.id,
        restaurant_id: menu.restaurant.id,
        restaurant_name: menu.restaurant.name,
        name: item.name,
        price: item.price,
        isVeg: item.isVeg,
        inStock: item.inStock,
        hasVariants: item.hasVariants,
      });
    }
    for (const sub of cat.subcategories || []) {
      for (const item of sub.items || []) {
        items.push({
          menu_item_id: item.id,
          restaurant_id: menu.restaurant.id,
          restaurant_name: menu.restaurant.name,
          name: item.name,
          price: item.price,
          isVeg: item.isVeg,
          inStock: item.inStock,
          hasVariants: item.hasVariants,
        });
      }
    }
  }
  return items;
}
