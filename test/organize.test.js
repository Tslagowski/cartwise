import test from 'node:test';
import assert from 'node:assert/strict';
import { aisleFor, classifyWant, splitHeading } from '../src/lib/categorize.js';
import { migrateGrocery, migrateWant, migrateAll, splitItemName } from '../src/lib/migrate.js';

test('aisles from real grocery names', () => {
  const cases = {
    'Canned chicken': 'Pantry',
    'Chicken tenderloin': 'Meat & Seafood',
    'Chicken salt - kinder': 'Spices & Sauces',
    'Avocado oil spray': 'Pantry',
    'Peppermint pretzel crisps': 'Snacks',
    'Greek Yogurt (tub)': 'Dairy & Eggs',
    'Egg whites': 'Dairy & Eggs',
    'Rice cakes': 'Snacks',
    'Rice (Bibigo)': 'Pantry',
    'Fruit (strawberries, banana, cuties, kiwi)': 'Produce',
    'Potatoes (gold/russet/sweet)': 'Produce',
    'Sourdough Bread (keto)': 'Bakery',
    'Dog treats': 'Pet',
    'Paper towels': 'Household',
    'Parchment Paper': 'Household',
    'Preworkout': 'Health',
    'Water Enhancers - (Mios)': 'Drinks',
    'Fairlife milk': 'Dairy & Eggs',
    'Barebell protein bars': 'Snacks',
    'Montreal steak seasoning': 'Spices & Sauces',
    'Ground turkey (97/3)': 'Meat & Seafood',
    'Mystery thing': 'Other',
  };
  for (const [name, aisle] of Object.entries(cases)) assert.equal(aisleFor(name), aisle, name);
});

test('headings split into name and note', () => {
  assert.deepEqual(splitHeading('Charles Trywhitt (wait for $40 deals)'), { name: 'Charles Trywhitt', note: 'wait for $40 deals' });
  assert.deepEqual(splitHeading('Barbour'), { name: 'Barbour', note: '' });
});

test('wishlist headings become brand or category', () => {
  assert.deepEqual(classifyWant('Barbour', 'Powell Quilted Jacket'), { brand: 'Barbour', category: 'Outerwear', note: '' });
  assert.deepEqual(classifyWant('Cooking', 'Blender'), { brand: '', category: 'Kitchen', note: '' });
  assert.deepEqual(classifyWant('TVs', 'LG C6H 77"'), { brand: '', category: 'Tech', note: '' });
  assert.deepEqual(classifyWant('Charles Trywhitt (wait for $40 deals)', 'Linen'), { brand: 'Charles Trywhitt', category: 'Tops', note: 'wait for $40 deals' });
  assert.equal(classifyWant('Bed', 'Premium Egyptian Cotton Percale sheets - LL Bean').category, 'Home');
  assert.equal(classifyWant('Electronics', 'Raspberry Pi').category, 'Tech');
  assert.equal(classifyWant('', 'Air fryer').category, 'Kitchen');
});

test('old grocery records upgrade', () => {
  assert.equal(migrateGrocery({ id: '1', name: 'Eggs', checked: false }).status, 'need');
  assert.equal(migrateGrocery({ id: '1', name: 'Eggs', checked: true, logged: false }).status, 'cart');
  const m = migrateGrocery({ id: '1', name: 'Eggs', checked: true, logged: true, category: 'Protein' });
  assert.equal(m.v, 3);
  assert.equal(m.status, 'stocked');
  assert.equal(m.aisle, 'Dairy & Eggs');
  assert.equal('category' in m, false);
  assert.equal(migrateGrocery(m), null);
});

test('old want records upgrade and keep notes', () => {
  const m = migrateWant({ id: 'w', name: 'Linen', group: 'Charles Trywhitt (wait for $40 deals)', notes: '' });
  assert.equal(m.brand, 'Charles Trywhitt');
  assert.equal(m.category, 'Tops');
  assert.equal(m.notes, 'wait for $40 deals');
  assert.equal('group' in m, false);
});

test('migrateAll only touches old records', () => {
  const ops = migrateAll({ groceries: [{ id: 'a', name: 'Eggs', v: 3, status: 'need' }, { id: 'b', name: 'Milk' }], wants: [] });
  assert.equal(ops.length, 1);
  assert.equal(ops[0].put.id, 'b');
});

test('sugar-free drinks stay drinks, pants stay clothing', () => {
  assert.equal(aisleFor('Juice - zero sugar'), 'Drinks');
  assert.equal(classifyWant('', 'Meta pant athletic slim fit').category, 'Bottoms');
  assert.equal(classifyWant('', 'Cast iron pan').category, 'Kitchen');
});

test('v3 splits "(details)" out of grocery names and keeps price history linked', () => {
  const ops = migrateAll({
    groceries: [{ id: 'a', name: 'Potatoes (gold/russet/sweet)', v: 2, status: 'need', aisle: 'Produce' }],
    products: [{ id: 'p', name: 'Potatoes (gold/russet/sweet)', brand: '' }, { id: 'q', name: 'Eggs' }],
  });
  const g = ops.find((o) => o.store === 'groceries').put;
  assert.equal(g.name, 'Potatoes');
  assert.equal(g.details, 'gold/russet/sweet');
  assert.equal(g.aisle, 'Produce');
  const prods = ops.filter((o) => o.store === 'products');
  assert.equal(prods.length, 1);
  assert.equal(prods[0].put.name, 'Potatoes');
});

test('names without parentheses are left alone', () => {
  assert.deepEqual(splitItemName('Eggs'), { name: 'Eggs', details: '' });
  assert.equal(migrateGrocery({ id: 'x', name: 'Eggs', v: 2, status: 'need' }).name, 'Eggs');
});

import { clothingCategory, suggestCategoryMoves } from '../src/lib/categorize.js';

test('clothing splits by item name (real wishlist items)', () => {
  const cases = {
    'Summit Flannel Shirt': 'Tops', '232 Cross-Knit Pullover': 'Tops', 'Fisherman Sweater': 'Tops', 'Classic Crew Neck Tee': 'Tops',
    'Denver waffle crew sweater': 'Tops', 'Linen Shirts': 'Tops', 'Stinson Pullover': 'Tops', 'Strato Tech Tee': 'Tops',
    'Better Sweater 1/4 Zip': 'Tops', 'Seaside 1/2 Zip 2.0': 'Tops', 'Coronado Pullover Hoodie 2.0': 'Tops', 'Tech Waffle Crew': 'Tops',
    'Boca Flannel Shirt': 'Tops', 'Forever Flannel Shirt': 'Tops', 'Crewneck': 'Tops',
    'Chino 2.0.': 'Bottoms', 'Kore short lined': 'Bottoms', 'Meta Elastic Waist Pant': 'Bottoms', 'Meta jogger': 'Bottoms', 'Meta pant': 'Bottoms',
    'Meta trouser': 'Bottoms', 'Seaside sweatpants': 'Bottoms', 'Slim leg straight chinos': 'Bottoms', 'Coronado pants': 'Bottoms',
    'Indigo / Indigo Stretch Selvedge': 'Bottoms', 'Denim Military Pant': 'Bottoms', 'Jack fit jeans': 'Bottoms',
    'R1 Air Jacket': 'Outerwear', 'Granite Crest Rain JKT': 'Outerwear', 'Intercepted FZ': 'Outerwear', 'Echo Insulated Jacket 3.0': 'Outerwear',
    'Bedale® Waxed Jacket': 'Outerwear', '530 Cafe Racer': 'Outerwear', 'Bomber Jacket': 'Outerwear', 'Racer Jacket': 'Outerwear',
    "Men's MT900 Hooded Down Puffer Jacket": 'Outerwear', 'Sweater Fleece Full-Zip Jacket': 'Outerwear', 'Powell Quilted Jacket': 'Outerwear',
    'Airknit Boxer Brief': 'Basics', 'Stormking- Black Matte': 'Shoes', 'Premier High Top - Black': 'Shoes', 'Slip-on with natural rubber sole': 'Shoes',
    'Tailoring': '',
  };
  for (const [name, cat] of Object.entries(cases)) assert.equal(clothingCategory(name), cat, name);
});

test('suggested moves only touch broad clothing categories, and skip items that already fit', () => {
  const moves = suggestCategoryMoves([
    { id: '1', name: 'R1 Air Jacket', category: 'Clothing' },
    { id: '2', name: 'Tailoring', category: 'Clothing' },
    { id: '3', name: 'Stormking- Black Matte', category: 'Shoes' },
    { id: '4', name: 'Blender', category: 'Kitchen' },
    { id: '5', name: 'Meta jogger', category: 'Clothes' },
  ]);
  assert.deepEqual(moves.map((m) => [m.name, m.to]), [['R1 Air Jacket', 'Outerwear'], ['Meta jogger', 'Bottoms']]);
});

test('new clothing wishes land in the finer category', () => {
  assert.equal(classifyWant('Vuori', 'Meta jogger').category, 'Bottoms');
  assert.equal(classifyWant('Barbour', 'Powell Quilted Jacket').category, 'Outerwear');
  assert.equal(classifyWant('Hongs', 'Tailoring').category, 'Other');
});
