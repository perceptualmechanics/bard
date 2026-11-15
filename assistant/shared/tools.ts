import type Anthropic from '@anthropic-ai/sdk';

/**
 * The agent's four tools, defined once. The Worker sends these on every
 * request, whatever the page sends, and the app runs them by these names, so
 * what Claude is offered and what the browser can run can't drift apart.
 *
 * Strict, so the API holds each input to its schema. The app still checks
 * every input before running it: model output is untrusted either way.
 */
const DEFINITIONS = {
  list_examples: {
    description:
      "Lists the example scenes bundled with bard.js, each with a one-line description and its full Fountain source. Read them before writing your first scene in a conversation: they show the subset of Fountain that bard.js stages.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  validate_script: {
    description:
      "Checks a draft Fountain script with bard.js's own parser. Returns ok with the figure and beat counts, or the errors and warnings with their line numbers. Call it on every draft before preview_script or apply_script, and fix any errors it reports.",
    input_schema: {
      type: 'object',
      properties: { script: { type: 'string', description: 'The whole draft, in Fountain.' } },
      required: ['script'],
      additionalProperties: false,
    },
  },
  preview_script: {
    description:
      "Stages a draft in the theater so the person can watch it, without replacing the current version. Call it once a draft validates. Returns as soon as the draft is on stage, with its figure and beat counts.",
    input_schema: {
      type: 'object',
      properties: { script: { type: 'string', description: 'The whole draft, in Fountain.' } },
      required: ['script'],
      additionalProperties: false,
    },
  },
  apply_script: {
    description:
      "Asks the person to replace the current script with this one. They see your summary and choose Apply or Reject. Returns the new version number, or that they rejected it with their reason, if they gave one. Only call it with a script that passed validate_script in this turn; any other script is refused.",
    input_schema: {
      type: 'object',
      properties: {
        script: { type: 'string', description: 'The whole new script, in Fountain.' },
        summary: {
          type: 'string',
          description: 'One line saying what changed, shown on the approval card. For example: "Adds Lena watching from stage left."',
        },
      },
      required: ['script', 'summary'],
      additionalProperties: false,
    },
  },
} satisfies Record<string, Omit<Anthropic.Beta.BetaTool, 'name'>>;

export type ToolName = keyof typeof DEFINITIONS;

export const TOOLS: Anthropic.Beta.BetaTool[] = Object.entries(DEFINITIONS).map(([name, definition]) => ({
  name,
  ...definition,
  strict: true,
}));

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(DEFINITIONS, name);
}
