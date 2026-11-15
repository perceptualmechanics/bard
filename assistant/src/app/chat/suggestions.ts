/**
 * The empty chat's suggested prompts: one that runs the whole agent loop and
 * two questions. Demo mode has a scripted answer for each; a test holds it
 * to this list.
 */
export const SUGGESTED_PROMPTS = [
  'Write a short scene: two strangers share an umbrella.',
  'How do I show a character hesitating?',
  'What can a bard.js scene include?',
] as const;
