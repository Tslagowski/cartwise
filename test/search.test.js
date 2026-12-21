import test from 'node:test';
import assert from 'node:assert/strict';
import { matchScore, searchItems, queryWords } from '../src/lib/search.js';

const items = [
  { name: 'Greek yogurt', brand: 'Chobani', details: '32 oz', aisle: 'Dairy & Eggs' },
  { name: 'Egg whites', brand: '', details: '', aisle: 'Dairy & Eggs' },
  { name: 'Eggs', brand: 'Kirkland', details: '5 dozen', aisle: 'Dairy & Eggs' },
  { name: 'Tomatoes', brand: '', details: 'roma', aisle: 'Produce' },
  { name: 'Jalapeño', brand: '', details: '', aisle: 'Produce' },
  { name: 'Chicken breast', brand: '', details: '', aisle: 'Meat' },
];
const fields = (g) => [g.name, g.brand, g.details, g.aisle];
const names = (q) => searchItems(items, q, fields).map((g) => g.name);

test('words match in any order and across fields', () => {
  assert.deepEqual(names('yogurt greek'), ['Greek yogurt']);
  assert.deepEqual(names('chobani'), ['Greek yogurt']);
  assert.deepEqual(names('roma tomato'), ['Tomatoes']);
});

test('plurals, accents and case are forgiven', () => {
  assert.deepEqual(names('EGGS').slice(0, 2).sort(), ['Egg whites', 'Eggs']);
  assert.deepEqual(names('tomatoes'), ['Tomatoes']);
  assert.deepEqual(names('jalapeno'), ['Jalapeño']);
});

test('names that start with the query come first', () => {
  assert.equal(names('egg')[0], 'Egg whites');
  assert.deepEqual(names('chick'), ['Chicken breast']);
});

test('aisle words match too, empty query matches nothing', () => {
  assert.equal(names('produce').length, 2);
  assert.deepEqual(names('   '), []);
  assert.equal(matchScore(['Milk'], 'bread'), 0);
});

test('queryWords drops a plural s but not ss', () => {
  assert.deepEqual(queryWords('Glass hummus'), ['glass', 'hummu']);
});
