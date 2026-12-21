const seed = [
  [
    'Campus Curry Co.',
    'North Indian, Punjabi',
    'Adityapur',
    4.6,
    22,
    'Paneer Butter Masala',
    'Dal Tadka',
    'Jeera Rice',
  ],
  [
    'Dum & Dastarkhwan',
    'Biryani, North Indian',
    'Bistupur',
    4.5,
    29,
    'Kadai Paneer',
    'Veg Biryani',
    'Boondi Raita',
  ],
  [
    'Crisp Dosa House',
    'South Indian, Dosa',
    'Adityapur',
    4.3,
    25,
    'Masala Dosa',
    'Idli Sambar',
    'Filter Coffee',
  ],
  [
    'Roll Junction',
    'Rolls, Burgers, Chinese',
    'RIT Road',
    4.4,
    18,
    'Paneer Roll',
    'Veg Noodles',
    'Aloo Burger',
  ],
  [
    'Slice Street',
    'Pizza, Cakes, Desserts',
    'Bistupur',
    4.1,
    32,
    'Tandoori Pizza',
    'Chocolate Cake',
    'Gulab Jamun',
  ],
  ['Tiffin Lane', 'Thalis, North Indian', 'Gamharia', 4.7, 26, 'Shahi Paneer', 'Aloo Gobi', 'Samosa'],
  [
    'Chole Chowk',
    'North Indian, Snacks',
    'RIT Road',
    4.2,
    20,
    'Chole Masala',
    'Chole Bhature',
    'Kulcha',
  ],
  ['Sunset Kitchen', 'North Indian, Punjabi', 'Adityapur', 4.4, 28, 'Rajma Masala', 'Lassi', 'Roti'],
];
export const samples = seed.map(([name, c, areaName, avgRating, deliveryTimeMinutes, ...names], i) => {
  const id = 'sample-' + i;
  if ([0, 1, 5].includes(i)) names.push('Chole Masala', 'Rajma Masala');
  const items = names.map((name, j) => ({
    id: id + '-' + j,
    name,
    restaurantId: id,
    isVeg: true,
    inStock: i === 5 && !j ? 'unavailable' : 'available',
    photo: j === 0 ? 'c' + i : null,
  }));
  return {
    id,
    name,
    cuisines: c.split(', '),
    areaName,
    avgRating,
    deliveryTimeMinutes,
    photo: 'c' + i,
    selectable: i !== 7,
    availabilityStatus: i === 7 ? 'CLOSED' : 'OPEN',
    items,
  };
});
export function sampleSearch(query) {
  const q = query.toLowerCase().replace(/s$/, '');
  return samples
    .filter(
      (r) =>
        q === 'north indian' ||
        [r.name, r.areaName, ...r.cuisines, ...r.items.map((d) => d.name)]
          .join(' ')
          .toLowerCase()
          .includes(q),
    )
    .map(({ items: _items, ...info }) => info);
}
