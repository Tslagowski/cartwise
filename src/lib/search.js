// Forgiving text search for short lists (groceries, usuals).
// Every word you type must appear somewhere in the item's fields, in any order:
// "yogurt greek" finds "Greek yogurt", "chobani" finds it by brand, "eggs" finds "Egg whites".

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9.%$]+/g, ' ')
    .trim();

// Drop a simple plural ending so "eggs" matches "egg" and "tomatoes" matches "tomato".
const stem = (w) => (w.length > 3 && w.endsWith('es') && /(ch|sh|x|o)es$/.test(w) ? w.slice(0, -2) : w.length > 2 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

export const queryWords = (q) => norm(q).split(' ').filter(Boolean).map(stem);

// Score: 0 = no match. Higher is better (name starts with the query > a name word starts with it > anywhere).
export function matchScore(fields, q) {
  const words = queryWords(q);
  if (!words.length) return 0;
  const [name, ...rest] = fields.map(norm);
  const hay = [name, ...rest].join(' ');
  if (!words.every((w) => hay.includes(w))) return 0;
  const nameWords = name.split(' ');
  let score = 1;
  if (name.startsWith(words.join(' '))) score += 4;
  score += words.filter((w) => nameWords.some((nw) => nw.startsWith(w))).length;
  return score;
}

// Items that match, best first, then alphabetical. fieldsOf(item) returns [name, ...other fields].
export function searchItems(items, q, fieldsOf) {
  return items
    .map((item) => ({ item, score: matchScore(fieldsOf(item), q) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || norm(fieldsOf(a.item)[0]).localeCompare(norm(fieldsOf(b.item)[0])))
    .map((r) => r.item);
}
