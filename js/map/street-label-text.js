const streetTypes = {
  Street: 'St',
  Drive: 'Dr',
  Court: 'Ct',
  Lane: 'Ln',
  Road: 'Rd',
  Circle: 'Cir',
  Place: 'Pl',
  Terrace: 'Ter',
  Avenue: 'Ave',
  Boulevard: 'Blvd',
};

const directions = { North: 'N', South: 'S', East: 'E', West: 'W' };

// Spelled-out ordinals present in the Fernwood source.
const ordinals = { Fourteenth: '14th', Fifteenth: '15th', Sixteenth: '16th', Seventeenth: '17th' };

// Share the display abbreviations with address search, retaining directional aliases.
export const streetSearchWords = new Map([
  ...Object.entries({ ...streetTypes, ...directions }).map(([full, short]) => [full.toLowerCase(), short.toLowerCase()]),
  ...Object.entries(ordinals).map(([full, short]) => [full.toLowerCase(), short.slice(0, -2)]),
]);

export function streetLabelText(name) {
  const words = name.split(' ');
  const type = streetTypes[words.at(-1)];
  if (!type || words.length < 2) return name;

  words[words.length - 1] = type;
  // A lone direction is the name itself, as in East Lane and West Lane.
  const direction = words.length > 2 ? directions[words[0]] : undefined;
  const stemIndex = direction ? 1 : 0;
  const stem = words[stemIndex];
  const ordinal = ordinals[stem] ?? (/^\d+(?:st|nd|rd|th)$/i.test(stem) ? stem.toLowerCase() : undefined);

  if (ordinal && words.length === stemIndex + 2) {
    words[stemIndex] = ordinal;
    if (direction) words[0] = direction;
  } else if (direction) {
    words.shift();
  }
  return words.join(' ');
}
