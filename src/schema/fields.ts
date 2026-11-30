import { COMPACT_MAX_ENTRIES, COMPACT_MAX_LEN, LIMITS, TEXT_KEYS } from '../core/conventions';

/**
 * Human-readable field reference. Drives BOTH the on-site "JSON guide" tab and the descriptions in
 * the generated JSON Schema (scripts/build-schema.ts), so the two cannot drift apart.
 */
export type Need = 'required' | 'one-of' | 'optional';

export interface FieldDoc {
  key: string;
  type: string;
  need: Need;
  note: string;
}

export const NEED_LABEL: Record<Need, string> = { required: 'Required', 'one-of': 'One of', optional: 'Optional' };

export const ROOT_FIELDS: FieldDoc[] = [
  { key: 'name', type: 'string', need: 'required', note: 'Your name. Large title of the masthead, and the PDF’s document title.' },
  { key: 'headline', type: 'string', need: 'optional', note: 'Line under the name. If absent, `role` and then `title` are used. A "\\n" starts a second line.' },
  { key: 'location', type: 'string', need: 'optional', note: 'First entry of the small facts line under the headline.' },
  {
    key: 'contact',
    type: 'object',
    need: 'optional',
    note: `Flat map of short values (max ${COMPACT_MAX_ENTRIES} entries, ${COMPACT_MAX_LEN} characters each, no nesting). Each value is added to the facts line. Links like [label](https://…) stay clickable.`,
  },
  { key: 'any number or true/false', type: 'number | boolean', need: 'optional', note: 'A top-level `yearsIT: 14` is shown on the facts line as "Years IT: 14".' },
  {
    key: 'any other key',
    type: 'string | array | object',
    need: 'optional',
    note: 'Becomes a section header, in file order. The key text is the header text ("Core Competencies"), so spell it as you want it to appear.',
  },
  { key: '"$schema", "version"', type: 'any', need: 'optional', note: 'Ignored by the renderer. Keys starting with `$`, and `version`, are free for your own metadata.' },
];

export const ITEM_FIELDS: FieldDoc[] = [
  { key: 'title  or  name', type: 'string', need: 'one-of', note: 'The item’s bold heading. Without either, the object is drawn as plain sub-sections instead of an item.' },
  { key: 'from, to', type: 'string | number | null', need: 'optional', note: 'Joined into a date range: "Jan 2023 – Feb 2026". `from` must be present for `to` to count.' },
  { key: 'current', type: 'boolean', need: 'optional', note: 'With `"to": null` and `true`, the range ends in "Present".' },
  { key: TEXT_KEYS.join(', '), type: 'string', need: 'optional', note: 'A paragraph under the heading. Also used for any string longer than 120 characters.' },
  {
    key: 'any other short string or number',
    type: 'string | number',
    need: 'optional',
    note: 'Examples: `company`, `issuer`, `institution`, `year`, `client`, `gpa`. Shown together on one muted line under the heading, in key order.',
  },
  {
    key: 'any array or object',
    type: 'array | object',
    need: 'optional',
    note: 'Becomes a sub-header with its content. In the Compact layout, `Highlights` (or `bullets`) arrays turn into bullets with no sub-header.',
  },
];

export const MARKUP: Array<{ syntax: string; result: string }> = [
  { syntax: '<bold>text</bold>', result: 'bold' },
  { syntax: '<italic>text</italic>', result: 'italic' },
  { syntax: '<underline>text</underline>', result: 'underlined (tags can be nested)' },
  { syntax: '[label](https://example.com)', result: 'clickable link; only http, https and mailto are allowed' },
  { syntax: 'https://example.com', result: 'also a link, but only inside `contact` and on an item’s muted line' },
];

export const LIMIT_DOCS: string[] = [
  `File size up to ${LIMITS.maxBytes / 1024} KB`,
  `Nesting up to ${LIMITS.maxDepth} levels (deeper than 4 header levels is drawn as bold lead-in text)`,
  `Up to ${LIMITS.maxNodes} values in total, and ${LIMITS.maxString.toLocaleString('en-US')} characters per string`,
];

/** How each JSON shape is drawn (the guide's "How values are drawn" table). */
export const MAPPING: Array<{ json: string; becomes: string }> = [
  { json: 'a top-level key', becomes: 'A section header, in file order' },
  { json: 'a nested key', becomes: 'A sub-header (levels 2 to 4; deeper becomes bold lead-in text)' },
  { json: 'a string', becomes: 'A paragraph' },
  { json: 'a list of strings', becomes: 'One paragraph each' },
  { json: 'a list of objects with title or name', becomes: 'Items: bold heading, one muted line of short values, then paragraphs and sub-sections' },
  { json: `a flat object of short values (up to ${COMPACT_MAX_ENTRIES})`, becomes: 'Compact "Label: value" lines' },
  { json: 'any other object', becomes: 'Its keys become sub-headers' },
];

export const MINIMAL_EXAMPLE = `{
  "name": "Your Name"
}`;

export const TYPICAL_EXAMPLE = `{
  "name": "Your Name",
  "headline": "What you do",
  "Experience": [
    {
      "title": "Job title",
      "company": "Company",
      "from": "Jan 2022",
      "to": null,
      "current": true,
      "Highlights": ["<bold>Result:</bold> what you achieved."]
    }
  ]
}`;
