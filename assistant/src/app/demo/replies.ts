import { SUGGESTED_PROMPTS } from '../chat/suggestions';

/**
 * Demo mode's replies: written by hand, not recorded from Claude. There's no
 * real output to record without API credits. Each is chosen by a pattern
 * on the latest message; the first match wins.
 */

/** Present in every demo build and in no other; the production build check looks for it. */
export const DEMO_BUILD_MARKER = 'bard-assistant:demo-build';

export type DemoReply = { kind: 'text'; text: string } | { kind: 'rate-limit' };

const RULES: readonly { pattern: RegExp; reply: DemoReply }[] = [
  {
    pattern: /simulate an error/i,
    reply: { kind: 'rate-limit' },
  },
  {
    pattern: /umbrella|short scene|write (me )?a scene/i,
    reply: {
      kind: 'text',
      text: `Here's one, in the Fountain subset bard.js stages:

\`\`\`
EXT. BUS STOP - NIGHT

Rain. MAYA stands under a wide black umbrella. A stranger, OREN, waits beside her, soaked.

MAYA
(tilting the umbrella)
There's room.

OREN
I'm already wet.

MAYA
Then you won't mind getting drier.

Oren steps under. They watch the road together.
\`\`\`

Once I can change the stage (weekend 2), I'll check a draft like this with bard.js and ask before replacing the scene.`,
    },
  },
  {
    pattern: /hesitat|pause|slow|longer/i,
    reply: {
      kind: 'text',
      text: `Put the hesitation in a **parenthetical** right before the line:

\`\`\`
TOMAS
(a long pause)
I can't stay, Ana.
\`\`\`

bard.js uses the parenthetical as the figure's pose for that line. It can't yet *hold* a beat longer, though: timing comes from the length of the text, and a script has no way to slow it. That's on the engine's list for its staging notes.`,
    },
  },
  {
    pattern: /what can|include|support|bard\.js/i,
    reply: {
      kind: 'text',
      text: `A bard.js scene is written in a subset of Fountain, the screenplay format:

- **Scene headings** like \`EXT. FOOTBRIDGE - DUSK\`
- **Action**, which plays as narration under the stage
- **Character cues and dialogue**: a figure enters the first time it speaks
- **Parentheticals**, which set the figure's pose for a line

Not yet: exits, camera moves, or pacing. Transitions like \`CUT TO:\` are dropped, since there's no camera to cut.`,
    },
  },
  {
    pattern: /^\s*(hi|hello|hey)\b/i,
    reply: {
      kind: 'text',
      text: "Hello. Describe a scene and I'll help you stage it. In demo mode my replies are scripted, so the suggested prompts work best.",
    },
  },
];

const FALLBACK: DemoReply = {
  kind: 'text',
  text: [
    "This is **demo mode**: replies are scripted, not from Claude, so I can only answer a few things. Try one of these:",
    SUGGESTED_PROMPTS.map(prompt => `- *${prompt}*`).join('\n'),
    'Type *simulate an error* to see how a failure looks.',
  ].join('\n\n'),
};

export function demoReplyFor(message: string): DemoReply {
  return RULES.find(rule => rule.pattern.test(message))?.reply ?? FALLBACK;
}
