import { randomUUID } from 'node:crypto';
import { family } from '../../consumer/meals.js';
import { samples } from './sample.js';
import {
  normalizeRestaurants,
  normalizeRestaurantMenu,
  normalizeSearchMenuItems,
} from './providers/food/normalizers.js';

export function campusClock(now = new Date()) {
  const local = new Date(now.getTime() + 330 * 60000);
  return {
    date: local.toISOString().slice(0, 10),
    dinner: ((local.getUTCDay() + 6) % 7) * 4 + 3,
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}
export const pilot = {
  hostelId: 'H',
  portionGrams: 125,
  price: 59,
  minimum: 15,
  maximum: 20,
  cutoff: '18:30',
  pickup: '19:20',
};
export async function selectDaily(meal, date, live, call) {
  if (!meal.targets.length) return null;
  const list = live
    ? (await call(0, { query: 'North Indian' }, normalizeRestaurants)).restaurants
    : samples.filter((r) => ['Campus Curry Co.', 'Dum & Dastarkhwan', 'Chole Chowk'].includes(r.name));
  const preferred = live && process.env.MESS_RESTAURANT_ID;
  const score = (r) => (r.avgRating ?? 4) - 0.1 * (r.distanceKm ?? 3);
  // A private pilot shortlist is a simulation, never a claim about merchant agreements.
  const ranked = list
    .filter(
      (r) =>
        r.selectable && r.id && r.availabilityStatus === 'OPEN' && (!preferred || r.id === preferred),
    )
    .sort((a, b) => score(b) - score(a));
  for (const r of ranked.slice(0, 3)) {
    const id = r.id;
    let items = r.items;
    if (live) {
      const menu = await call(1, { restaurantId: id, page: 1, pageSize: 5 }, (p) =>
        normalizeRestaurantMenu(p, { expectedRestaurantId: id }),
      );
      items = menu.categories.flatMap((c) => [c, ...c.subcategories].flatMap((g) => g.items));
    }
    for (const target of meal.targets) {
      const type = family(target);
      const listed = items.find(
        (d) => family(d.name) === type && d.isVeg !== false && d.inStock !== 'unavailable',
      );
      if (!listed && target !== meal.targets[0]) continue;
      const query = listed?.name || target;
      const results = live
        ? (
            await call(2, { restaurantId: id, query, vegOnly: true }, (p) =>
              normalizeSearchMenuItems(p, { expectedRestaurantId: id }),
            )
          ).items
        : items;
      const dish = results.find((d) => {
        const match = items.find((m) => m.id === d.id);
        return (
          d.id &&
          d.restaurantId === id &&
          d.isVeg === true &&
          d.inStock === 'available' &&
          family(d.name) === type &&
          (!match ||
            (match.name.toLowerCase() === d.name.toLowerCase() &&
              match.inStock !== 'unavailable' &&
              match.isVeg !== false))
        );
      });
      if (dish) {
        const handle = randomUUID();
        return {
          ...pilot,
          handle,
          offerId: handle,
          date,
          meal,
          restaurantId: id,
          restaurant: r.name,
          itemId: dish.id,
          name: dish.name,
          imageUrl: dish.imageUrl || listed?.imageUrl,
          photo: dish.photo || { paneer: 'c0', chole: 'c6', rajma: 'c7' }[type],
          sample: !live,
        };
      }
    }
  }
  return null;
}
