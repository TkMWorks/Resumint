/** Brand spellings that no generic rule can guess. */
const OVERRIDES: Record<string, string> = {
  linkedin: 'LinkedIn',
  github: 'GitHub',
  gitlab: 'GitLab',
  youtube: 'YouTube',
  stackoverflow: 'Stack Overflow',
};

/**
 * Turn a JSON key into header text.
 *   "yearsIT" -> "Years IT",  "snake_case" -> "Snake case",  "Already A Phrase" -> unchanged.
 */
export function labelFor(key: string): string {
  const o = OVERRIDES[key.toLowerCase()];
  if (o) return o;
  if (/\s/.test(key)) return key;
  const spaced = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
