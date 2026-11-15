import type Anthropic from '@anthropic-ai/sdk';
import { SUGGESTED_PROMPTS } from '../chat/suggestions';

/**
 * Demo mode's side of the conversation: written by hand, not recorded from
 * Claude. There's no real output to record without API credits.
 *
 * A plain message is answered by the first rule whose pattern matches. The
 * agent loop is scripted step by step: each step is chosen from the tool
 * results the app's real tools sent back, so validation really runs through
 * bard.js, previews really stage, and the ending depends on what the person
 * chose on the approval card.
 */

/** Present in every demo build and in no other; the production build check looks for it. */
export const DEMO_BUILD_MARKER = 'bard-assistant:demo-build';

type MessageParam = Anthropic.Beta.BetaMessageParam;

export type DemoBlock =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly id: string; readonly name: string; readonly input: object };

export type DemoReply =
  | { readonly kind: 'message'; readonly blocks: readonly DemoBlock[]; readonly stopReason: 'end_turn' | 'tool_use' }
  | { readonly kind: 'rate-limit' };

const say = (text: string): DemoReply => ({ kind: 'message', blocks: [{ type: 'text', text }], stopReason: 'end_turn' });

let toolUseCount = 0;
/** Says something, then calls a tool, as the model does. */
function act(text: string, name: string, input: object): DemoReply {
  const call: DemoBlock = { type: 'tool_use', id: `toolu_demo_${++toolUseCount}`, name, input };
  return { kind: 'message', blocks: text ? [{ type: 'text', text }, call] : [call], stopReason: 'tool_use' };
}

/** The scene the loop writes, as it ends up. */
export const UMBRELLA_SCENE = `Title: Shared Umbrella

EXT. BUS STOP - NIGHT

Rain. MAYA stands under a wide black umbrella. A stranger, OREN, waits beside her, soaked.

MAYA
(tilting the umbrella)
There's room.

OREN
(shivering)
I'm already wet.

MAYA
Then you won't mind getting drier.

Oren steps under. They watch the road together.
`;

/**
 * The first draft, with a deliberate slip: a blank line between Oren's
 * parenthetical and his line, which leaves the parenthetical with no
 * dialogue. The parser reports it, so the fix-and-validate step shows.
 */
export const UMBRELLA_FIRST_DRAFT = UMBRELLA_SCENE.replace('(shivering)\n', '(shivering)\n\n');

export const UMBRELLA_SUMMARY = 'A new scene: two strangers share an umbrella at a bus stop.';

const RULES: readonly { pattern: RegExp; reply: () => DemoReply }[] = [
  {
    pattern: /simulate an error/i,
    reply: () => ({ kind: 'rate-limit' }),
  },
  {
    pattern: /umbrella|short scene|write (me )?a scene/i,
    reply: () =>
      act("I'll look at the example scenes first, so the draft uses what bard.js can stage.", 'list_examples', {}),
  },
  {
    pattern: /hesitat|pause|slow|longer/i,
    reply: () =>
      say(`Put the hesitation in a **parenthetical** right before the line:

\`\`\`
TOMAS
(a long pause)
I can't stay, Ana.
\`\`\`

It reads as direction to anyone reading the script, but this theater doesn't draw poses yet, and it can't *hold* a beat longer either: timing comes from the length of the text, and a script has no way to slow it. That's on the engine's list for its staging notes.`),
  },
  {
    pattern: /what can|include|support|bard\.js/i,
    reply: () =>
      say(`A bard.js scene is written in a subset of Fountain, the screenplay format:

- **Scene headings** like \`EXT. FOOTBRIDGE - DUSK\`
- **Action**, which plays as narration under the stage
- **Character cues and dialogue**: a figure enters the first time it speaks
- **Parentheticals**, kept as direction, though the theater doesn't draw poses yet
- **Centered text** like \`> THE END <\`

Not yet: exits, camera moves, or pacing. Transitions like \`CUT TO:\` are dropped, since there's no camera to cut.`),
  },
  {
    pattern: /^\s*(hi|hello|hey)\b/i,
    reply: () =>
      say("Hello. Describe a scene and I'll help you stage it. In demo mode my replies are scripted, so the suggested prompts work best."),
  },
];

const fallback = (): DemoReply =>
  say(
    [
      "This is **demo mode**: replies are scripted, not from Claude, so I can only answer a few things. Try one of these:",
      SUGGESTED_PROMPTS.map(prompt => `- *${prompt}*`).join('\n'),
      'Type *simulate an error* to see how a failure looks.',
    ].join('\n\n'),
  );

interface ToolResult {
  readonly name: string;
  readonly content: string;
}

/** The next step of the loop, from what the last tool said. */
function nextStep({ name, content }: ToolResult): DemoReply {
  switch (name) {
    case 'list_examples':
      return act("Here's a first draft. Checking it with bard.js.", 'validate_script', { script: UMBRELLA_FIRST_DRAFT });
    case 'validate_script':
      return content.startsWith('ok')
        ? act('It validates. Here it is on stage.', 'preview_script', { script: UMBRELLA_SCENE })
        : act("The parser found a parenthetical with no line after it. Fixing that.", 'validate_script', {
            script: UMBRELLA_SCENE,
          });
    case 'preview_script':
      return act('Want to keep it?', 'apply_script', { script: UMBRELLA_SCENE, summary: UMBRELLA_SUMMARY });
    case 'apply_script': {
      const applied = content.match(/^Applied as version (\d+)\./);
      if (applied) {
        return say(`It's on stage as version ${applied[1]}. The Versions list under the theater can step back to the earlier one.`);
      }
      const reason = content.match(/<reason>\n([\s\S]*)\n<\/reason>/)?.[1];
      if (!reason) return say('No problem; the stage is as it was. What would you like instead?');
      const quoted = reason.split('\n').map(line => `> ${line}`).join('\n');
      return say(`Understood. You said:\n\n${quoted}\n\nTell me what to change and I'll redraft it.`);
    }
    default:
      return fallback();
  }
}

/** The person's own words: the store sends any script context as an earlier block. */
function lastUserText(content: MessageParam['content']): string {
  if (typeof content === 'string') return content;
  const texts = (content ?? []).flatMap(block => (block.type === 'text' ? [block.text] : []));
  return texts.at(-1) ?? '';
}

/** What the scripted model says next, given the conversation so far. */
export function demoReplyFor(messages: readonly MessageParam[]): DemoReply {
  const last = messages.at(-1);
  if (!last) return fallback();

  if (Array.isArray(last.content)) {
    const results = last.content.flatMap(block => (block.type === 'tool_result' ? [block] : []));
    if (results.length) {
      // Each result names its call by id; the call says which tool it was.
      const calls = (messages.at(-2)?.content ?? []) as readonly { type: string; id?: string; name?: string }[];
      const result = results.at(-1)!;
      const name = calls.find(block => block.type === 'tool_use' && block.id === result.tool_use_id)?.name ?? '';
      return nextStep({ name, content: typeof result.content === 'string' ? result.content : '' });
    }
  }

  const text = lastUserText(last.content);
  return RULES.find(rule => rule.pattern.test(text))?.reply() ?? fallback();
}
