// Spotting directions inside action text: bard.js's own addition, not
// Fountain's. Every pattern comes from the one table in directions.js.
import { DIRECTIONS, STAGE_AREAS } from './directions.js';

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Names and areas match in any case even inside a caps row, whose literal
// words don't: each letter becomes its own [xX] class, so no regex needs the
// i flag, and a NAMELIKE slot's \p{Lu} still means a capital.
const anyCase = s => [...s].map(ch => {
  const lo = ch.toLowerCase(), up = ch.toUpperCase();
  return lo === up ? escape(ch) : `[${lo}${up}]`;
}).join('');

// Longest first, so "upstage left" wins over "upstage" and "MARA JANE" over "MARA".
const alternation = words => [...words].sort((a, b) => b.length - a.length).map(anyCase).join('|');


// Anything up to the end of the sentence: a thing the stage doesn't model.
const THING = '[^.!?]*[^.!?\\s]';
// The same, but capitalised the way a name is: "crosses to TOMMAS" is a
// direction with a typo in it; "turns to leave" is just action.
const NAMELIKE = '\\p{Lu}[^.!?]*[^.!?\\s]';
const ENDS_IN_PUNCTUATION = /[.:]$/;

/**
 * @param {string} say  a row's pattern, as in DIRECTIONS
 * @param {Record<string,string>} slots  regex source for each placeholder
 * @returns {RegExp|null} null when a slot it needs has nothing to match (no cast)
 */
function compileSay(say, slots, caps) {
  let src = '';
  let missing = false;
  for (const [, slot, open, close, either, literal] of say.matchAll(/\{(\w+)\}|(\[)|(\])|\(([\w ]+(?:\|[\w ]+)+)\)|(.)/g)) {
    if (slot) {
      if (!slots[slot]) missing = true;
      src += `(?<${slot}>${slots[slot]})`;
    } else if (open) src += '(?:';
    else if (close) src += ')?';
    else if (either) src += `(?:${either.split('|').map(word => (caps ? escape(word) : anyCase(word))).join('|')})`;
    else src += caps ? escape(literal) : anyCase(literal);
  }
  if (missing) return null;
  // A pattern that ends on its own punctuation ("FADE OUT.") may run straight
  // into more action; any other must end the sentence first, so a THING can't
  // stop halfway through a line and hand the rest over as action.
  const tail = ENDS_IN_PUNCTUATION.test(say)
    ? '(?:\\s+(?<rest>\\S.*))?$'
    : '(?:[.!?]+(?:\\s+(?<rest>\\S.*))?)?$';
  return new RegExp(`^(?<said>${src})${tail}`, 'u');
}

// The words a caps row opens with, for noticing a line that tries one and
// misses ("LIGHTS FLICKER."). Rows that share a first word share that word
// alone, so every LIGHTS cue counts; others keep up to two words ("PUSH IN").
function openings() {
  const leads = DIRECTIONS.filter(r => r.caps)
    .map(r => r.say.split(/[{[]/)[0].trim().split(/\s+/).slice(0, 2))
    .filter(words => words[0]);
  const shared = word => leads.filter(w => w[0] === word).length > 1;
  return [...new Set(leads.map(w => (shared(w[0]) ? w.slice(0, 1) : w).join(' ')))]
    .map(lead => new RegExp(`^${escape(lead)}(?![A-Za-z])`));
}

// Built on first use, not at import: a module that runs nothing when loaded
// is one a bundler can leave out whole for a consumer that never parses.
let shared;
function vocabulary() {
  return shared ??= {
    areaOf: new Map(Object.entries(STAGE_AREAS).flatMap(([key, { say }]) => say.map(phrase => [phrase.toLowerCase(), key]))),
    openings: openings(),
  };
}

/**
 * Compile the table against a script's cast.
 * @param {Record<string,string>} castNames  key -> name as written in its cue
 * @returns {(line: string) => null | {
 *   row: object, said: string, rest: string, who?: string, target?: string,
 *   area?: string, subject?: { key?: string, area?: string, thing?: string }
 * } | { attempted: true, said: string, why: string }}
 */
export function directionSpotter(castNames) {
  const { areaOf: AREA_OF, openings: OPENINGS } = vocabulary();
  const keyOf = new Map(Object.entries(castNames).map(([key, name]) => [name.toLowerCase(), key]));
  const names = keyOf.size ? alternation(keyOf.keys()) : null;
  const areas = alternation(AREA_OF.keys());
  const strict = { who: names, target: names, area: areas, mask: "\\p{L}[\\p{L}\\p{M}'-]*",
    subject: [names, areas, THING].filter(Boolean).join('|') };
  // A warn row again with a name-shaped slot where the name should be: a line
  // that fits only this way is a direction naming someone the stage doesn't
  // have. Its actor, if it opens with one, still has to be in the cast.
  const looseSlots = row => ({ ...strict, target: NAMELIKE, who: row.say.startsWith('{who}') ? names : NAMELIKE });

  const rows = DIRECTIONS.map(row => ({
    row,
    re: compileSay(row.say, strict, row.caps),
    near: row.warn ? compileSay(row.say, looseSlots(row), row.caps) : null,
  }));

  const subjectOf = text => {
    const lower = text.toLowerCase();
    if (keyOf.has(lower)) return { key: keyOf.get(lower) };
    if (AREA_OF.has(lower)) return { area: AREA_OF.get(lower) };
    return { thing: text };
  };

  return line => {
    for (const { row, re } of rows) {
      const m = re?.exec(line);
      if (!m) continue;
      const g = m.groups;
      return {
        row,
        said: g.said.trim(),
        rest: g.rest ?? '',
        who: g.who && keyOf.get(g.who.toLowerCase()),
        target: g.target && keyOf.get(g.target.toLowerCase()),
        area: g.area && AREA_OF.get(g.area.toLowerCase()),
        subject: g.subject && subjectOf(g.subject),
        mask: g.mask,
      };
    }
    for (const { row, near } of rows) {
      const g = near?.exec(line)?.groups;
      if (!g) continue;
      const named = row.say.startsWith('{who}') ? g.target : g.who ?? g.subject;
      return { attempted: true, said: g.said.trim(), why: `"${named}" isn't anyone in the cast` };
    }
    if (OPENINGS.some(re => re.test(line))) {
      const said = line.split(/(?<=[.!?])\s/)[0];
      return { attempted: true, said, why: "it isn't one of the directions bard.js knows" };
    }
    return null;
  };
}
