export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const times = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];
// Semicolon separates choices. A question mark marks uncertain transcription.
const bread = 'Bread, Jam and butter, ';
const drinks = ', Milk / tea, Banana / egg';
const raw = [
  [
    bread + 'Besan chilla, Green chutney, Sauce' + drinks,
    'Jeera rice, Roti, Arhar dal, Seasonal veg gravy, Seasonal dry sabzi, Curd, Pickle',
    'Poha, Lal chana sabzi, Tea',
    'Plain rice, Roti, Masoor dal, Onion salad;Veg korma;Butter chicken (4 pieces)',
  ],
  [
    bread + 'Plain paratha, Aloo chana sabzi' + drinks + ', Sprouts?',
    'Plain rice, Roti, Sambar, Kadhi pakoda, Seasonal dry sabzi, Salad, Papad',
    'Chow mein, Ketchup, Coffee',
    'Jeera rice, Chana dal tadka, Roti, Seasonal dry sabzi, Gulab jamun',
  ],
  [
    bread + 'Dalia, Moong and lal chana sprouts' + drinks,
    'Plain rice, Roti, Dal fry, Seasonal veg gravy, Aloo palak bhujia, Boondi raita, Salad',
    'Chatpata chana masala, Fried chilli, Chaat masala, Tea',
    'Plain rice, Roti, Chana dal, Onion salad;Matar mushroom;Chicken Hyderabadi',
  ],
  [
    bread + 'Idli and vada, Sambar, Chutney' + drinks,
    'Plain rice, Roti, Dal, Rajma, Seasonal dry sabzi, Dahi, Pickle, Salad',
    'Litti chokha, Green chutney / tomato chutney, Coffee',
    'Veg pulao, Roti, Chana dal tadka, Aloo phulgobhi matar, Suji halwa',
  ],
  [
    bread + 'Sattu paratha / methi paratha, Aloo matar sabzi' + drinks,
    'Plain rice, Roti, Dal tadka, Green moong masala, Aloo bhujia, Veg raita',
    'Samosa, Aloo matar, Tea',
    'Peas pulao, Chana khesari dal?, Roti, Onion salad;Paneer keema;Egg curry (2 pieces)',
  ],
  [
    bread + 'Aloo paratha, Green chutney' + drinks,
    'Plain rice, Roti, Dal makhani, Onion salad, Papad;Paneer (variety unspecified);Fish curry (2 pieces)',
    'Saag pyaz pakori, Mirch lahsun chutney, Coffee',
    'Masala chokha, Curd, Papad, Pickle;;;Khichri with ghee / Veg pulao with chana dal tadka',
  ],
  [
    'Chole bhature, Jalebi (2), Pickle, Tea',
    'Veg raita, Onion salad;Mushroom biryani;Chicken biryani;Rice, Dal, Roti, Paneer / chicken, Veg raita',
    'No snacks',
    'Plain rice, Dal, Lal chana / chole masala, Roti, Mixed veg, Ice cream / boondi?',
  ],
];
export const meals = raw.flatMap((day, d) =>
  day.map((text, t) => {
    const [base, veg, meat, alt] = text.split(';');
    return { label: days[d] + ' ' + times[t].toLowerCase(), base, veg, meat, alt };
  }),
);
export function mealFor(index, choice = 'base') {
  const m = meals[index];
  if (!m) throw Error('Invalid meal');
  const text =
    choice === 'alt' && m.alt
      ? m.alt
      : [m.base, choice === 'meat' ? m.meat : m.veg].filter(Boolean).join(', ');
  const targets = /rice|roti|pulao|biryani|paratha/i.test(text)
    ? ['paneer butter masala', 'chole masala', 'rajma masala'].filter(
        (_, i) => ![/paneer/i, /chole|chana/i, /rajma/i][i].test(text),
      )
    : [];
  return { index, choice, label: m.label, items: text.split(', '), targets };
}
export function family(name) {
  if (
    /combo|meal|thali|rice|chawal|kulcha|bhatur|naan|roll|parath|biryani|roti|sandwich|pakor|pizza|salad|dry|starter|wrap|bowl|dosa|pulao|chilli|noodles|burger|bread|dessert|\+/i.test(
      name,
    )
  )
    return '';
  if (/paneer/i.test(name) && /masala|makhan|kadhai|kadai|gravy|shahi|palak|curry|lababdar/i.test(name))
    return 'paneer';
  if (/chh?ole|channa? masala|chana masala/i.test(name)) return 'chole';
  return /rajma/i.test(name) ? 'rajma' : '';
}
