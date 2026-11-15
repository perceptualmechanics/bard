/**
 * The empty chat's suggested prompts. Each works without Claude seeing the
 * scene on stage (it can't until weekend 2), and demo mode has a scripted
 * reply for each one; a test holds both to this list.
 */
export const SUGGESTED_PROMPTS = [
  'Write a short scene: two strangers share an umbrella.',
  'How do I show a character hesitating?',
  'What can a bard.js scene include?',
] as const;
