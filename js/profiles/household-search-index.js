import { streetSearchWords } from '../map/street-label-text.js';

function words(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];
}

function addressWords(value) {
  return words(value).map((word) => streetSearchWords.get(word) ?? word.replace(/^(\d+)(st|nd|rd|th)$/, '$1'));
}

const strictAddressWords = new Set(['n', 's', 'e', 'w', 'st', 'dr', 'ct', 'ln', 'rd', 'cir', 'pl', 'ter', 'ave', 'blvd']);
const fullStreetWords = new Map();
for (const [full, short] of streetSearchWords) {
  if (!fullStreetWords.has(short)) fullStreetWords.set(short, []);
  fullStreetWords.get(short).push(full);
}

function matchesAddress(terms, query) {
  let start = 0;
  for (const token of query) {
    const index = terms.findIndex((term, i) => {
      if (i < start) return false;
      if (strictAddressWords.has(token)) return term === token;
      if (/^\d+$/.test(token)) return /^\d+$/.test(term) && term.startsWith(token);
      return term.startsWith(token) || fullStreetWords.get(term)?.some((full) => full.startsWith(token));
    });
    if (index === -1) return false;
    start = index + 1;
  }
  return true;
}

export function buildHouseholdSearchIndex(households) {
  const entries = new Map();
  for (const { household, streetAddress } of households) {
    const { id, address, people = [], dogs = [] } = household;
    for (const [kind, label, recordId, photo] of [
      ['address', address],
      ...people.map(({ id, firstName, photo }) => ['person', firstName, id, photo]),
      ...dogs.map(({ id, name, photo }) => ['dog', name, id, photo]),
    ]) {
      if (!label) continue;
      const key = JSON.stringify([id, kind, recordId]);
      entries.set(key, {
        id, kind, label, address, recordId, photo,
        terms: kind === 'address'
          ? [addressWords(address), addressWords(streetAddress ?? address)]
          : words(label),
      });
    }
  }
  return [...entries.values()];
}

function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

export function searchHouseholds(index, query) {
  const tokens = words(query);
  if (!tokens.length) return [];
  const addressTokens = addressWords(query);
  const hits = [];
  for (const entry of index) {
    let score;
    if (entry.kind === 'address') {
      if (entry.terms.some((terms) => matchesAddress(terms, addressTokens))) {
        score = entry.terms.some((terms) => terms.join(' ') === addressTokens.join(' ')) ? 0 : 2;
      }
    } else if (tokens.every((token) => entry.terms.some((term) => term.includes(token)))) {
      score = entry.terms.join(' ') === tokens.join(' ') ? 0 : 1;
    } else if (tokens.length === 1 && tokens[0].length >= 4 &&
      entry.terms.some((term) => oneEditApart(term.slice(0, tokens[0].length), tokens[0]) || oneEditApart(term, tokens[0]))) {
      score = 3;
    }
    if (score !== undefined) hits.push({ entry, score });
  }
  return hits.sort((a, b) => a.score - b.score || a.entry.label.localeCompare(b.entry.label)).map(({ entry }) => entry);
}

