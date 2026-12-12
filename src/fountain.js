import { compileScript } from './compile.js';
import { directionSpotter } from './spotting.js';


// Boneyard (/* */) and notes ([[ ]]) in one alternation, so whichever opens
// first wins and a note inside a boneyard goes with it.
const COMMENT_RE = /\/\*[\s\S]*?\*\/|\[\[[\s\S]*?\]\]/g;
const UNCLOSED_OPENERS = [
  { token: '/*', message: 'Boneyard opened with /* is never closed with */.' },
  { token: '[[', message: 'Note opened with [[ is never closed with ]].' },
];

// A marker counts only against the words it wraps (Fountain's rule), so
// "5 * 3 * 2" keeps its asterisks; underscores also need a word edge, so
// "a_b_c" keeps its.
const EMPHASIS_RES = [
  /\*\*\*(?=\S)([^*]*?\S)\*\*\*/g,
  /\*\*(?=\S)([^*]*?\S)\*\*/g,
  /\*(?=\S)([^*]*?\S)\*/g,
  /(?<![A-Za-z0-9])_(?=\S)([^_]*?\S)_(?![A-Za-z0-9])/g,
];

/**
 * A row's words with the markers off, trimmed, and for each character whether
 * a marker wrapped it: kept in step as the markers go, because the same word
 * can stand in the row marked and unmarked.
 * @param {boolean[]} [marks]  marks `raw` already carries
 * @returns {{ text: string, marks: boolean[] }}
 */
function unmark(raw, marks = Array(raw.length).fill(false)) {
  let text = raw;
  for (const re of EMPHASIS_RES) {
    const kept = [];
    let from = 0;
    text = text.replace(re, (marked, words, at) => {
      kept.push(...marks.slice(from, at), ...Array(words.length).fill(true));
      from = at + marked.length;
      return words;
    });
    marks = [...kept, ...marks.slice(from)];
  }
  const lead = text.length - text.trimStart().length;
  text = text.trim();
  return { text, marks: marks.slice(lead, lead + text.length) };
}

const cleanText = raw => unmark(raw).text;

/** The marked runs, as [start, end) pairs. */
function ranges(marks) {
  const runs = [];
  marks.forEach((marked, i) => {
    if (!marked) return;
    if (marks[i - 1]) runs.at(-1)[1] = i + 1;
    else runs.push([i, i + 1]);
  });
  return runs;
}

/** A line or a passage of narration; `emphasis` only when it has any, so the event is otherwise as it was. */
const spoken = (event, marks) => {
  const emphasis = ranges(marks);
  return emphasis.length ? { ...event, emphasis } : event;
};

const SCENE_HEADING_RE = /^(int|ext|est|i\.?\/e)[.\s/]/i;
const FORCED_SCENE_RE = /^\.(?!\.)/; // one leading dot forces a heading; ".." doesn't
const SCENE_NUMBER_RE = /\s*#[^#\n]+#\s*$/; // trailing "#12#" scene numbering

const TRANSITION_RE = /^[A-Z0-9 .'-]*[A-Z]\s*TO:\s*$/; // "CUT TO:", "SMASH CUT TO:"
const FORCED_TRANSITION_RE = /^>\s*[^<]*$/; // leading `>` with no matching `<` (that's centered text)
const CENTERED_RE = /^>\s*(.+?)\s*<\s*$/;
const PAGE_BREAK_RE = /^=\s*=\s*=+\s*$/;

const PARENTHETICAL_RE = /^\(([^)]*)\)\s*$/;

// Sections (#) and synopses (=, but not the === of a page break) are the
// writer's outline, which Fountain never prints.
const OUTLINE_RE = /^(#|=(?!=))/;
const FORCED_ACTION_RE = /^!(?!!)/;
const LYRIC_RE = /^~\s*/;

const TITLE_KEY_RE = /^([A-Za-z][A-Za-z0-9 '-]*):\s*(.*)$/;
const TITLE_CONTINUATION_RE = /^(?: {3,}|\t)\s*(\S.*)$/;

function isSceneHeading(line) {
  return SCENE_HEADING_RE.test(line) || FORCED_SCENE_RE.test(line);
}

function headingText(line) {
  const stripped = FORCED_SCENE_RE.test(line) ? line.slice(1) : line;
  return stripped.replace(SCENE_NUMBER_RE, '').trim();
}

/**
 * A character cue is a line that's either forced with a leading `@`, or is
 * entirely uppercase (letters that appear must be uppercase — digits,
 * spaces, and a small set of punctuation don't count against it) with at
 * least one real letter in it, so a bare number or "---" can't qualify. Any
 * alphabet with capitals will do; a name in one without needs the `@`.
 * Extension (a trailing "(V.O.)", "(CONT'D)", etc.) and a trailing `^`
 * (dual dialogue) are parsed off before that check.
 */
function parseCueLine(rawLine) {
  let line = rawLine.trim();
  let forced = false;
  if (line.startsWith('@')) { forced = true; line = line.slice(1).trim(); }

  let dual = false;
  if (line.endsWith('^')) { dual = true; line = line.slice(0, -1).trim(); }

  let extension = null;
  const extMatch = line.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (extMatch) { line = extMatch[1].trim(); extension = extMatch[2].trim(); }

  const isAllCapsName = /\p{Lu}/u.test(line) && !/\p{Ll}/u.test(line) &&
    /^[\p{L}\p{M}\p{N} .'’&#-]+$/u.test(line);

  return { name: line, extension, forced, dual, valid: forced ? line.length > 0 : isAllCapsName };
}

/** A row with a lyric's ~ taken off: sung or spoken, it stages as words. */
function sung(row) {
  return row.trim().replace(LYRIC_RE, '');
}

function slugifyKey(name) {
  return name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'unnamed';
}

function isVoiceExtension(extension) {
  return !!extension && /\b(v\.?\s*o\.?|o\.?\s*s\.?)\b/i.test(extension);
}

/**
 * Remove notes and boneyard, and remember which source line each remaining
 * line began on: a comment can swallow newlines, and diagnostics have to
 * point at the line the writer actually sees.
 */
function stripComments(source) {
  let text = '';
  let line = 1;
  const lineOf = [1];
  const keep = s => {
    for (const ch of s) {
      text += ch;
      if (ch === '\n') lineOf.push(++line);
    }
  };
  let last = 0;
  for (const m of source.matchAll(COMMENT_RE)) {
    keep(source.slice(last, m.index));
    for (const ch of m[0]) if (ch === '\n') line++;
    last = m.index + m[0].length;
  }
  keep(source.slice(last));
  return { text, lineOf };
}

/** @returns {{ meta: Record<string,string>|null, start: number }} start is the first body line's index */
// Directions that need no cast, for telling an opening "FADE IN:" from a
// title-page key that happens to have the same shape. Built on first use.
let spotUncast;

function extractTitlePage(lines) {
  const meta = {};
  let key = null;
  let i = 0;
  spotUncast ??= directionSpotter({});
  if (spotUncast(lines[0]?.trim() ?? '')?.row?.event.type === 'transition') return { meta: null, start: 0 };
  while (i < lines.length && lines[i].trim() !== '') {
    const more = key && lines[i].match(TITLE_CONTINUATION_RE);
    const m = !more && lines[i].match(TITLE_KEY_RE);
    if (more) meta[key] = meta[key] ? `${meta[key]}\n${more[1].trim()}` : more[1].trim();
    else if (m) { key = m[1].trim().toLowerCase(); meta[key] = m[2].trim(); }
    else return { meta: null, start: 0 };
    i++;
  }
  if (i === 0) return { meta: null, start: 0 };
  while (i < lines.length && lines[i].trim() === '') i++; // consume the blank separator(s)
  return { meta, start: i };
}

/**
 * Blocks are what blank lines part, except that a scene heading is always one
 * line: whatever runs on under it is a block of its own.
 * @returns {{ rows: string[], lines: number[], underHeading: boolean }[]} each row with its source line number
 */
function splitBlocks(lines, lineOf, start) {
  const blocks = [];
  let cur = null;
  for (let i = start; i < lines.length; i++) {
    const row = lines[i].trim();
    if (row === '' || OUTLINE_RE.test(row) || PAGE_BREAK_RE.test(row)) {
      cur = null;
    } else {
      const underHeading = !!cur && isSceneHeading(cur.rows[0].trim());
      if (!cur || underHeading) { cur = { rows: [], lines: [], underHeading }; blocks.push(cur); }
      cur.rows.push(lines[i]);
      cur.lines.push(lineOf[i]);
    }
  }
  return blocks;
}

/**
 * Whether a row stages as a direction, which no cue does: "LIGHTS UP." has a
 * cue's capitals, and the action under it isn't its dialogue. Forcing the cue
 * (@BLACKOUT) keeps a character whose name is one.
 */
const isDirection = (row, spot) => !!spot(cleanText(row))?.row;

/**
 * Every character cue in the script, key -> name as first written, before
 * anything is staged: a direction can name someone before their first line
 * ("MARA crosses downstage left." opening a scene).
 */
function cueNames(blocks) {
  const firsts = blocks.filter(({ rows }) => rows.length > 1).map(({ rows }) => rows[0].trim())
    .filter(first => !FORCED_ACTION_RE.test(first) && !isSceneHeading(first) && parseCueLine(first).valid);
  const named = rows => {
    const names = {};
    for (const { name } of rows.map(parseCueLine)) names[slugifyKey(name)] ??= name;
    return names;
  };
  // "MARA EXITS." is a direction only once MARA is known, so everything that
  // could be a cue is cast first, and the directions then taken back out.
  const spot = directionSpotter(named(firsts));
  return named(firsts.filter(first => !isDirection(first, spot)));
}

/**
 * @typedef {{ severity: 'error'|'warning', line: number|null, message: string }} Diagnostic
 *   An error means part of the script won't be staged as written; a warning
 *   means it stages, but something the writer wrote is dropped or reread.
 *   `line` is 1-based in the source as given (title page, notes and boneyard
 *   included), or null for a problem with the script as a whole.
 */

/**
 * Parse a Fountain-subset script into bard.js's native scene shape.
 * @param {string} source
 * @returns {{ meta: Record<string,string>|null, scenes: {slug:string,cast:string[],events:object[]}[],
 *             castNames: Record<string,string>, diagnostics: Diagnostic[] }}
 */
export function parseFountainScript(source) {
  // Composed, so an Ë typed as one character and as E plus a mark name one person.
  const { text, lineOf } = stripComments(source.normalize('NFC').replace(/\r\n?/g, '\n'));
  const allLines = text.split('\n');

  /** @type {Diagnostic[]} */
  const diagnostics = [];
  const report = (severity, line, message) => diagnostics.push({ severity, line, message });

  for (const { token, message } of UNCLOSED_OPENERS) {
    const at = text.indexOf(token);
    if (at >= 0) report('error', lineOf[text.slice(0, at).split('\n').length - 1], message);
  }

  const { meta, start } = extractTitlePage(allLines);
  const blocks = splitBlocks(allLines, lineOf, start);

  const scenes = [];
  const castNames = {};
  const allNames = cueNames(blocks);
  const spot = directionSpotter(allNames);
  let scene = null;
  let onStage = null;
  let held = null; // a transition written before any scene, which opens the first

  function ensureScene() {
    if (!scene) openScene('');
  }

  function openScene(slug) {
    scene = { slug, cast: new Set(), events: held ? [held] : [] };
    held = null;
    onStage = new Set();
    scenes.push(scene);
  }

  function enter(key) {
    onStage.add(key);
    scene.cast.add(key);
  }

  function speak(key, name, { text, marks }, mask, voice) {
    ensureScene();
    if (!onStage.has(key)) {
      enter(key);
      scene.events.push({ type: 'enter', keys: [key] });
    }
    if (!(key in castNames)) castNames[key] = name;
    scene.events.push(spoken({ type: 'line', key, text, mask: mask || undefined, voice: !!voice || undefined }, marks));
  }

  function narrate(raw, marked) {
    ensureScene();
    const { text, marks } = unmark(raw, marked);
    scene.events.push(spoken({ type: 'chorus', text }, marks));
  }

  /**
   * The events a spotted direction stages, given who is on stage now; [] when
   * it stages nothing (an exit by someone already gone), or null when the line
   * has to stay action. Either way, a direction that can't stage as written
   * says why.
   */
  function direct(hit, line) {
    const base = hit.row.event;
    const text = hit.said;
    const name = key => allNames[key];
    const warn = message => report('warning', line, `"${text}": ${message}`);
    const subject = hit.subject ?? (hit.who && { key: hit.who });
    switch (base.type) {
      case 'camera': {
        const event = { ...base, text };
        if (subject?.key && !onStage.has(subject.key)) {
          warn(`${name(subject.key)} isn't on stage, so the shot frames the whole stage.`);
          Object.assign(event, { subject: null, area: null });
        } else if (subject) {
          Object.assign(event, { subject: subject.key ?? null, area: subject.area ?? null });
        }
        return [event];
      }
      case 'transition':
      case 'beat':
        return [{ ...base, text }];
      case 'enter':
        if (onStage.has(hit.who)) { warn(`${name(hit.who)} is already on stage.`); return []; }
        enter(hit.who);
        return [{ type: 'enter', keys: [hit.who], text }];
      case 'exit':
        if (!onStage.has(hit.who)) { warn(`${name(hit.who)} isn't on stage, so there's no one to leave.`); return []; }
        onStage.delete(hit.who);
        return [{ type: 'exit', keys: [hit.who], ...(hit.area && { via: hit.area }), text }];
      case 'move': {
        if (hit.target && (hit.target === hit.who || !onStage.has(hit.target))) {
          warn(`${name(hit.target)} isn't on stage to cross to, so it stays action.`);
          return null;
        }
        const events = [];
        if (!onStage.has(hit.who)) {
          warn(`${name(hit.who)} wasn't on stage, so they enter to cross.`);
          enter(hit.who);
          events.push({ type: 'enter', keys: [hit.who] });
        }
        events.push({ type: 'move', key: hit.who, ...(hit.area ? { area: hit.area } : { toward: hit.target }), text });
        return events;
      }
      case 'turn': {
        const missing = [hit.who, hit.target].find(k => k && !onStage.has(k));
        if (missing) { warn(`${name(missing)} isn't on stage, so it stays action.`); return null; }
        return [{ type: 'turn', key: hit.who, ...(base.away ? { away: true } : { toward: hit.target }), text }];
      }
      case 'mask':
      case 'unmask':
        if (!onStage.has(hit.who)) { warn(`${name(hit.who)} isn't on stage, so it stays action.`); return null; }
        return [{ type: base.type, key: hit.who, ...(hit.mask && { mask: slugifyKey(hit.mask) }), text }];
      case 'light': {
        if (base.kind !== 'spot') return [{ ...base, text }];
        if (subject.thing) { warn(`there's no "${subject.thing}" on stage to light, so it stays action.`); return null; }
        if (subject.key && !onStage.has(subject.key)) {
          warn(`${name(subject.key)} isn't on stage, so the spot lights the whole stage.`);
          return [{ ...base, subject: null, area: null, text }];
        }
        return [{ ...base, subject: subject.key ?? null, area: subject.area ?? null, text }];
      }
      default:
        return null;
    }
  }

  /** An action block, with any directions it opens a row with staged as such. */
  function stageAction(rows, lines) {
    let action = [];
    const flush = () => {
      if (action.length) narrate(action.map(row => row.text).join(' '), action.flatMap(({ marks }, i) => (i ? [false, ...marks] : marks)));
      action = [];
    };
    rows.forEach((raw, i) => {
      if (LYRIC_RE.test(raw.trim())) {
        const text = sung(raw);
        action.push({ text, marks: Array(text.length).fill(false) }); // its markers come off with the rest, in narrate
        return;
      }
      let { text, marks } = unmark(raw);
      while (text) {
        const hit = spot(text);
        if (hit?.attempted) report('warning', lines[i], `"${hit.said}" reads like a direction, but ${hit.why}; it's staged as action.`);
        const events = hit && !hit.attempted ? direct(hit, lines[i]) : null;
        if (!events) { action.push({ text, marks }); break; }
        flush();
        scene.events.push(...events);
        marks = marks.slice(text.length - hit.rest.length); // what's left is the row's tail
        text = hit.rest;
      }
    });
    flush();
  }

  for (const { rows, lines, underHeading } of blocks) {
    const first = rows[0].trim();
    if (underHeading) report('warning', lines[0], 'A scene heading needs a blank line after it; this is staged as if it had one.');

    if (FORCED_ACTION_RE.test(first)) {
      narrate(rows.map(l => sung(l).replace(FORCED_ACTION_RE, '')).join(' '));
      continue;
    }

    if (isSceneHeading(first)) {
      openScene(headingText(first));
      continue;
    }

    // Fountain's transitions ("… TO:", or forced with >), and the ones in the
    // table it leaves to action ("FADE OUT.").
    const said = first.replace(/^>\s*/, '');
    const hit = rows.length === 1 && spot(cleanText(said));
    if (rows.length === 1 && !CENTERED_RE.test(first) && (TRANSITION_RE.test(first) ||
        FORCED_TRANSITION_RE.test(first) || (hit?.row?.event.type === 'transition' && !hit.rest))) {
      let event;
      if (hit && !hit.attempted && hit.row.event.type === 'transition') {
        event = { ...hit.row.event, text: hit.said };
      } else {
        report('warning', lines[0], `Transition "${said}" isn't one bard.js knows, so it plays as a cut.`);
        event = { type: 'transition', kind: 'cut', text: said };
      }
      if (scene) scene.events.push(event);
      else held = event;
      continue;
    }

    const centered = first.match(CENTERED_RE);
    if (rows.length === 1 && centered) {
      narrate(centered[1]);
      continue;
    }

    const cue = parseCueLine(first);
    if (cue.forced && !cue.valid) {
      report('error', lines[0], 'A forced character cue (@) needs a name after the @.');
    }

    if (rows.length > 1 && cue.valid && !isDirection(first, spot)) {
      if (cue.dual) {
        report('warning', lines[0],
          `Dual dialogue (^) isn't staged at the same time: ${cue.name} speaks after the line before.`);
      }
      const key = slugifyKey(cue.name);
      const voice = isVoiceExtension(cue.extension);
      let mask = null;
      let buf = [];
      let pending = null; // a parenthetical still waiting for its dialogue
      const dangling = p => report('error', p.line, `Parenthetical ${p.text} has no dialogue after it.`);
      const flush = () => {
        if (buf.length) {
          speak(key, cue.name, unmark(buf.join(' ')), mask, voice);
          buf = [];
        }
      };
      rows.slice(1).forEach((rawLine, i) => {
        const row = rawLine.trim();
        const paren = row.match(PARENTHETICAL_RE);
        const beat = paren && spot(row);
        if (beat?.row?.event.type === 'beat') {
          flush();
          if (pending) dangling(pending);
          pending = null;
          ensureScene();
          scene.events.push({ ...beat.row.event, text: beat.said });
        } else if (paren) {
          flush();
          if (pending) dangling(pending);
          pending = { text: row, line: lines[i + 1] };
          mask = slugifyKey(paren[1]);
        } else {
          buf.push(sung(row));
          pending = null;
        }
      });
      flush();
      if (pending) dangling(pending);
      continue;
    }

    // A capitalised direction ("CLOSE ON MARA.") is not a cue missing its dialogue.
    if (rows.length === 1 && cue.valid && !spot(cleanText(first))) {
      report('warning', lines[0],
        `"${first}" reads as a character cue with no dialogue under it, so it's staged as action. ` +
        'If it is a cue, put the dialogue on the next line with no blank line between.');
    }

    ensureScene();
    stageAction(rows, lines);
  }

  if (held) {
    ensureScene();
    scene.events.push(held);
  }

  if (!scenes.some(s => s.events.length)) {
    report('error', null, 'The script has nothing to stage: no action, dialogue or centered text.');
  }

  return {
    meta,
    scenes: scenes.map(s => ({ slug: s.slug, cast: [...s.cast], events: s.events })),
    castNames,
    diagnostics,
  };
}

/**
 * Convenience wrapper mirroring compileLegacyScript: parse then flatten via
 * compileScript in one call. `meta`/`castNames` ride along on the returned
 * object, with `diagnostics` (Player only ever reads `.scenes`/`.timeline`, so this is additive,
 * not a shape change) — a consumer authoring in Fountain gets the script's
 * title-page metadata and a key->as-written-name map for free, instead of
 * having to reverse-engineer how a character's name became its slug.
 */
export function compileFountainScript(source, opts = {}) {
  const { meta, scenes, castNames, diagnostics } = parseFountainScript(source);
  return { ...compileScript(scenes, opts), meta, castNames, diagnostics };
}
