// ============================================================
// Winter menu + cart-reconciliation invariants.
//
// Runs on plain Node (node:test / node:assert) against a CommonJS compile of
// the real modules — no test-runner dependency is added to the site. Build the
// compile first, then run:
//
//   npx tsc -p tsconfig.test.json
//   node --test tests/winter.test.cjs
//
// These guard the seasonal set, the decision not to invent prices, the
// per-item modifiers (espresso builds vs matcha vs food), and the stored-cart
// reconciliation that must drop retired summer and fall lines — and unpriced
// winter lines — while keeping and re-pricing valid regular ones.
// ============================================================

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  orderMenu,
  unitPriceCents,
  reconcileCartLine,
  reconcileCart,
  lineIsCurrent,
} = require('../.tmp-test/lib/order.js');
const {
  winterMenu,
  WINTER_IMAGE_WIDTH,
  WINTER_IMAGE_HEIGHT,
} = require('../.tmp-test/lib/site.js');

const byId = new Map(
  orderMenu.flatMap((c) => c.items.map((it) => [it.id, it])),
);
const item = (id) => {
  const it = byId.get(id);
  assert.ok(it, `expected order item ${id} to exist`);
  return it;
};

const WINTER_IDS = [
  'winter-cinnamon-roll-latte',
  'winter-gingerbread-latte',
  'winter-peppermint-cuban-mocha',
  'winter-sugar-cookie',
  'winter-brown-butter-sage-cappuccino',
  'winter-simmer-pot-matcha',
  'winter-banoffee-pie-yogurt-bowl',
  'winter-rosemary-ham-sandwich',
];

const BLURBS = {
  'winter-cinnamon-roll-latte':
    'Housemade cinnamon roll syrup + housemade cream cheese frosting drizzle + cinnamon + espresso + milk',
  'winter-gingerbread-latte': 'Housemade gingerbread syrup + espresso + milk',
  'winter-peppermint-cuban-mocha':
    'Your choice of Cuban or mocha infused with peppermint + espresso + milk',
  'winter-sugar-cookie':
    'Housemade sugar cookie syrup + espresso + milk. Also available: sugar cookie cold foam',
  'winter-brown-butter-sage-cappuccino':
    'Housemade brown butter sage syrup + espresso + milk',
  'winter-simmer-pot-matcha':
    'Housemade spiced cranberry orange syrup + milk + matcha',
  'winter-banoffee-pie-yogurt-bowl':
    'Honey vanilla Greek yogurt + granola + caramelized bananas + dulce de leche + crumbled shortbread + shaved chocolate',
  'winter-rosemary-ham-sandwich':
    'Brioche bun + ham + Gouda cheese + housemade rosemary honey Dijon aioli + arugula',
};

// ---- the seasonal set -----------------------------------------------------

test('exactly the eight winter items, in two seasonal categories', () => {
  const seasonal = orderMenu.filter((c) => c.seasonal);
  assert.deepEqual(
    seasonal.map((c) => c.id),
    ['winter-drinks', 'winter-food'],
  );
  assert.deepEqual(
    seasonal.map((c) => c.heading),
    ['Winter Drinks', 'Winter Food'],
  );
  const ids = seasonal.flatMap((c) => c.items.map((it) => it.id));
  assert.deepEqual(ids, WINTER_IDS);
  const all = orderMenu.flatMap((c) => c.items.map((it) => it.id));
  for (const gone of [
    'blueberry-latte',
    'banana-pudding-latte',
    'root-beer-float-flash-brew',
    'cereal-milk-latte',
    'pina-colada-lemonade',
    'dragon-fruit-lemonade',
    'peach-cobbler-yogurt-bowl',
    'summer-affogato',
    'fall-pumpkin-spice',
    'fall-peanut-butter',
    'fall-smore',
    'fall-brown-bear-cold-brew',
    'fall-apple-chaider',
    'fall-honey-butter',
    'fall-mediterranean-toast',
    'fall-caramel-apple-toast',
  ]) {
    assert.ok(!all.includes(gone), `retired id ${gone} must be absent`);
  }
});

test('winter ids are explicit and winter-prefixed', () => {
  for (const g of winterMenu.groups) {
    for (const it of g.items) assert.ok(it.id.startsWith('winter-'), it.id);
  }
});

test('names and recipes are the written winter board, with the obvious typos fixed', () => {
  assert.equal(winterMenu.title, 'The Winter Menu is here.');
  assert.equal(item('winter-peppermint-cuban-mocha').name, 'Peppermint Cuban / Peppermint Mocha');
  assert.equal(
    item('winter-brown-butter-sage-cappuccino').name,
    'Brown Butter Sage Cappuccino (6oz hot or 12oz iced)',
  );
  assert.equal(item('winter-rosemary-ham-sandwich').name, 'Rosemary Ham Sandwich');
  for (const [id, blurb] of Object.entries(BLURBS)) {
    assert.equal(item(id).description, blurb);
  }
  const copy = Object.values(BLURBS).join('\n');
  assert.equal(copy.includes('esprssso'), false);
  assert.equal(copy.includes('caramalized'), false);
  assert.equal(copy.includes('caramelized bananas'), true);
});

test('winter prices match the closest fall or regular items', () => {
  assert.equal(item('winter-cinnamon-roll-latte').priceCents, 650);
  assert.equal(item('winter-gingerbread-latte').priceCents, 650);
  assert.equal(item('winter-peppermint-cuban-mocha').priceCents, 600);
  assert.equal(item('winter-sugar-cookie').priceCents, 650);
  assert.equal(item('winter-simmer-pot-matcha').priceCents, 550);
  assert.equal(item('winter-banoffee-pie-yogurt-bowl').priceCents, 1000);
  assert.equal(item('winter-rosemary-ham-sandwich').priceCents, 1100);
  const sage = item('winter-brown-butter-sage-cappuccino');
  assert.equal(sage.priceCents, 600);
  assert.equal(sage.unpriced, undefined);
  const iced = sage.modifiers
    .find((g) => g.id === 'temp')
    .options.find((o) => o.value === 'Iced');
  assert.equal(iced.priceCents, 50);
  assert.equal(
    unitPriceCents(sage.priceCents, [
      { groupId: 'temp', label: 'Hot or Iced', value: 'Iced', priceCents: 50 },
    ]),
    650,
  );
  const kept = reconcileCartLine(
    rawLine({ itemId: 'winter-cinnamon-roll-latte', name: 'Cinnamon Roll Latte', priceCents: 650 }),
  );
  assert.equal(kept.priceCents, 650);
});

test('every winter item carries a 128px svg emblem + provenance alt', () => {
  assert.equal(WINTER_IMAGE_WIDTH, 128);
  assert.equal(WINTER_IMAGE_HEIGHT, 128);
  for (const g of winterMenu.groups) {
    for (const it of g.items) {
      assert.match(it.image, /^\/images\/winter\/.+\.svg$/);
      assert.ok(it.alt && it.alt.length > 10, `alt for ${it.id}`);
    }
  }
});

// ---- default modifiers per build -----------------------------------------

const groupIds = (it) => (it.modifiers ?? []).map((g) => g.id);

test('espresso drinks take temp/milk/flavor/extra-shot with the usual upcharges', () => {
  for (const id of [
    'winter-cinnamon-roll-latte',
    'winter-gingerbread-latte',
    'winter-peppermint-cuban-mocha',
    'winter-sugar-cookie',
  ]) {
    assert.deepEqual(groupIds(item(id)), ['temp', 'milk', 'flavor', 'shot'], id);
  }
  const latte = item('winter-cinnamon-roll-latte');
  const oat = latte.modifiers
    .find((g) => g.id === 'milk')
    .options.find((o) => o.value === 'Oat');
  assert.equal(oat.priceCents, 100);
  const flavor = latte.modifiers
    .find((g) => g.id === 'flavor')
    .options.find((o) => o.value === 'Caramel');
  assert.equal(flavor.priceCents, 50);
  const shot = latte.modifiers
    .find((g) => g.id === 'shot')
    .options.find((o) => o.value === 'Extra Shot of Espresso');
  assert.equal(shot.priceCents, 100);
  // The upcharge math itself is unchanged. A priced base of 650 plus these
  // three choices is still 900 — winter rows just have no base to add it to.
  assert.equal(
    unitPriceCents(650, [
      { groupId: 'milk', label: 'Milk', value: 'Oat', priceCents: 100 },
      { groupId: 'flavor', label: 'Flavor', value: 'Caramel', priceCents: 50 },
      { groupId: 'shot', label: 'Extra Shot', value: 'Extra Shot of Espresso', priceCents: 100 },
    ]),
    900,
  );
});

test('Simmer Pot Matcha has milk and temperature, and no espresso shot', () => {
  const matcha = item('winter-simmer-pot-matcha');
  assert.deepEqual(groupIds(matcha), ['temp', 'milk', 'flavor']);
  assert.ok(!groupIds(matcha).includes('shot'));
});

test('the bowl and the sandwich take no modifiers', () => {
  assert.deepEqual(groupIds(item('winter-banoffee-pie-yogurt-bowl')), []);
  assert.deepEqual(groupIds(item('winter-rosemary-ham-sandwich')), []);
});

// ---- stored-cart reconciliation ------------------------------------------

const rawLine = (over) => ({
  key: 'x',
  itemId: 'latte',
  name: 'Latte',
  priceCents: 550,
  qty: 1,
  modifiers: [],
  ...over,
});

test('a retired summer line is dropped, never remapped or charged', () => {
  const summer = rawLine({ itemId: 'blueberry-latte', name: 'Blueberry Latte', priceCents: 650 });
  assert.equal(reconcileCartLine(summer), null);
  assert.ok(!lineIsCurrent(summer));
});

test('a retired fall line is dropped, never remapped onto a winter item', () => {
  const fall = rawLine({ itemId: 'fall-pumpkin-spice', name: 'Pumpkin Spice', priceCents: 650 });
  assert.equal(reconcileCartLine(fall), null);
  assert.ok(!lineIsCurrent(fall));
});

test('a valid regular line survives and is re-priced from canonical data', () => {
  const oatLatte = rawLine({
    itemId: 'latte',
    priceCents: 999, // stale/tampered stored price
    modifiers: [{ groupId: 'milk', label: 'Milk', value: 'Oat', priceCents: 999 }],
  });
  const fixed = reconcileCartLine(oatLatte);
  assert.ok(fixed);
  assert.equal(fixed.itemId, 'latte');
  assert.equal(fixed.priceCents, 650); // 550 + canonical oat 100
  assert.equal(fixed.modifiers[0].priceCents, 100);
  assert.ok(!lineIsCurrent(oatLatte)); // stored price disagreed → not "current"
});

test('a modifier that no longer resolves drops the whole line', () => {
  const bogus = rawLine({
    modifiers: [{ groupId: 'milk', label: 'Milk', value: 'Unicorn', priceCents: 0 }],
  });
  assert.equal(reconcileCartLine(bogus), null);
});

test('a mixed cart keeps the regular line and the priced winter line, and drops retired ones', () => {
  const mixed = [
    rawLine({ itemId: 'blueberry-latte', name: 'Blueberry Latte', priceCents: 650 }),
    rawLine({ itemId: 'fall-pumpkin-spice', name: 'Pumpkin Spice', priceCents: 650 }),
    rawLine({ itemId: 'winter-cinnamon-roll-latte', name: 'Cinnamon Roll Latte', priceCents: 1 }),
    rawLine({ itemId: 'latte', priceCents: 550, qty: 2 }),
  ];
  const out = reconcileCart(mixed);
  assert.equal(out.length, 2);
  assert.equal(out[0].itemId, 'winter-cinnamon-roll-latte');
  assert.equal(out[0].priceCents, 650);
  assert.equal(out[1].itemId, 'latte');
  assert.equal(out[1].qty, 2);
  assert.equal(out[1].priceCents, 550);
});

test('reconcileCart merges lines that collapse to the same key', () => {
  const out = reconcileCart([
    rawLine({ itemId: 'latte', priceCents: 550, qty: 1 }),
    rawLine({ itemId: 'latte', priceCents: 550, qty: 3 }),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].qty, 4);
});
