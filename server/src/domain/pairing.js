const recipes = [
  {key:'chana', query:'chana masala', family:/\b(chana|channa|chole|chhole|chickpeas?)\b/i},
  {key:'rajma', query:'rajma masala', family:/\b(rajma|rajmah|kidney beans?)\b/i},
  {key:'paneer', query:'paneer butter masala', family:/\b(paneer|cottage cheese)\b/i},
];

export function complementarySides(messItems) {
  const plate=messItems.join(' ');
  const staples=/\b(rice|chawal|pulao|jeera)\b/i.test(plate) ? 'rice' :
    /\b(rotis?|chapatis?|phulkas?|naan|parathas?)\b/i.test(plate) ? 'flatbread' : '';
  return recipes.filter(r=>!r.family.test(plate)).map(({key,query})=>({
    key, query, reason:staples ? `Adds a curry for the ${staples} without repeating a main ingredient.`
      : 'Adds a vegetarian curry with a main ingredient missing from the mess menu.',
  }));
}

export function recipeFor(name) {
  const dish=String(name || '');
  if (/\b(combo|meal|thali|rice|chawal|kulcha|bhature?|bhatura|puri|roti|naan|roll|salad|chaat|sandwich|biryani|wrap|pulao|soup|pizza|paratha|dry|snack|dosa|burger|bowl)\b|\+/i.test(dish)) return null;
  const matches=recipes.filter(r=>r.family.test(dish));
  if (matches.length!==1) return null;
  const recipe=matches[0];
  if (recipe.key==='paneer' && !/\b(butter masala|makhani|makhanwala)\b/i.test(dish)) return null;
  if (recipe.key==='chana' && !/\b(masala|chole|chhole|curry|gravy)\b/i.test(dish)) return null;
  return recipe;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Checks whether the mess plate already contains the proposed pilot side.
 */
export function menuContainsProposedSide(messItems = []) {
  return messItems.some(item=>recipes[0].family.test(item));
}

/**
 * Checks whether a dish duplicates an item already present on the mess plate.
 */
export function dishDuplicatesMessPlate(dishName, messItems = []) {
  const dishNorm = String(dishName || '').toLowerCase();
  const dishTokens = new Set(tokenize(dishName));

  for (const messItem of messItems) {
    const mTokens = tokenize(messItem).filter((t) => !['steamed', 'two', 'tadka', 'plain', 'and'].includes(t));
    if (mTokens.length === 0) continue;
    const lowerMess = messItem.toLowerCase().trim();
    if (dishNorm.includes(lowerMess)) return messItem;
    if (mTokens.every((t) => dishTokens.has(t))) return messItem;
    // Handle exact core overlap like "dal" matching "Dal tadka"
    for (const core of ['dal', 'rice', 'roti', 'rotis', 'lauki', 'chana', 'chole', 'paneer']) {
      if (mTokens.includes(core) && dishTokens.has(core)) {
        return messItem;
      }
    }
  }
  return null;
}

/**
 * Checks whether a dish name matches a supported pilot recipe.
 */
export function matchesSupportedPilotRecipe(dishName) {
  return Boolean(recipeFor(dishName));
}

/**
 * Transparent, deterministic rule evaluation for a candidate dish against tonight's mess menu.
 * No LLM, no fabricated score. Never assigns ₹59 to arbitrary non-pilot items.
 */
export function evaluateDishPairing({ dish, selectedRestaurant, messItems }) {
  const checks = [];

  const recipe=recipeFor(dish?.name);
  const suggestion=complementarySides(messItems).find(s=>s.key===recipe?.key);
  if (recipe && !suggestion) {
    return {
      eligible: false,
      code: 'MENU_ALREADY_HAS_SIDE',
      reason: 'Tonight’s menu already includes this main ingredient.',
      checks: [{ rule: 'Menu gap check', passed: false, detail: 'Already on the plate.' }],
    };
  }
  if (suggestion) checks.push({ rule: 'Menu gap check', passed: true, detail: suggestion.reason });

  if (!selectedRestaurant || !selectedRestaurant.id || selectedRestaurant.availabilityStatus !== 'OPEN') {
    return {
      eligible: false,
      code: 'RESTAURANT_NOT_OPEN',
      reason: 'Select an OPEN restaurant before pairing a dish.',
      checks: [...checks, { rule: 'Open kitchen', passed: false, detail: 'Restaurant is missing or not OPEN.' }],
    };
  }
  checks.push({ rule: 'Open kitchen', passed: true, detail: `${selectedRestaurant.name} is OPEN.` });

  if (!dish || typeof dish.id !== 'string' || dish.id.trim() === '') {
    return {
      eligible: false,
      code: 'MISSING_ITEM_ID',
      reason: 'Skipped: dish is missing a verified item identifier.',
      checks: [...checks, { rule: 'Identifier check', passed: false, detail: 'No menu item ID.' }],
    };
  }
  checks.push({ rule: 'Identifier check', passed: true, detail: `Item ID present.` });

  if (dish.restaurantId !== selectedRestaurant.id) {
    return {
      eligible: false,
      code: 'WRONG_RESTAURANT',
      reason: 'Skipped: item does not belong to the selected restaurant.',
      checks: [
        ...checks,
        { rule: 'Restaurant scope', passed: false, detail: 'Returned restaurant ID did not match selection.' },
      ],
    };
  }
  checks.push({ rule: 'Restaurant scope', passed: true, detail: 'Matches selected restaurant.' });

  if (dish.isVeg !== true) {
    return {
      eligible: false,
      code: dish.isVeg === false ? 'NON_VEG_SKIPPED' : 'DIET_UNVERIFIED',
      reason:
        dish.isVeg === false
          ? 'Skipped: non-vegetarian dish excluded by pilot vegetarian rule.'
          : 'Skipped: vegetarian status is unverified.',
      checks: [...checks, { rule: 'Vegetarian filter', passed: false, detail: 'Not confirmed vegetarian.' }],
    };
  }
  checks.push({ rule: 'Vegetarian filter', passed: true, detail: 'Confirmed vegetarian.' });

  if (dish.inStock !== 'available') {
    return {
      eligible: false,
      code: dish.inStock === 'unavailable' ? 'OUT_OF_STOCK' : 'STOCK_UNVERIFIED',
      reason:
        dish.inStock === 'unavailable'
          ? 'Skipped: item is out of stock.'
          : 'Skipped: stock status is ambiguous or unverified.',
      checks: [...checks, { rule: 'Stock check', passed: false, detail: `Stock is ${dish.inStock}.` }],
    };
  }
  checks.push({ rule: 'Stock check', passed: true, detail: 'In stock.' });

  const duplicateOf = dishDuplicatesMessPlate(dish.name, messItems);
  if (duplicateOf) {
    return {
      eligible: false,
      code: 'DUPLICATE_OF_MESS_ITEM',
      reason: `Skipped: duplicates "${duplicateOf}" already on tonight's mess plate.`,
      checks: [...checks, { rule: 'Duplicate check', passed: false, detail: `Matches ${duplicateOf}.` }],
    };
  }
  checks.push({ rule: 'Duplicate check', passed: true, detail: 'Does not duplicate tonight’s mess items.' });

  if (!recipe) {
    return {
      eligible: false,
      code: 'RECIPE_NOT_SUPPORTED',
      reason:
        'This item does not match a supported standalone curry.',
      checks: [...checks, { rule: 'Supported pilot recipe', passed: false, detail: 'Unsupported dish.' }],
    };
  }
  checks.push({
    rule: 'Supported pilot recipe',
    passed: true,
    detail: 'Matches a supported curry. Portion and price are separate simulated terms.',
  });

  return {
    eligible: true,
    code: 'ELIGIBLE',
    recipeKey: recipe.key,
    reason: suggestion.reason,
    checks,
  };
}