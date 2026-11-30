/**
 * Generates public/resume.schema.json from the shared conventions + field docs.
 *   npm run schema
 * `npm run build` runs it first, and a test fails if the committed file is stale.
 */
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPACT_MAX_ENTRIES, COMPACT_MAX_LEN, LIMITS, MASTHEAD_HEADLINE_KEYS, TEXT_KEYS } from '../src/core/conventions';
import { ROOT_FIELDS, ITEM_FIELDS } from '../src/schema/fields';

const note = (key: string, list = ROOT_FIELDS) => (list.find((f) => f.key === key)?.note ?? '').replaceAll('`', '"');
const itemNote = (key: string) => note(key, ITEM_FIELDS);

export const SCHEMA_ID = 'https://resumint.websites.tkmworks.co.in/resume.schema.json';

export function buildSchema(): Record<string, unknown> {
  const markup = { $ref: '#/$defs/markup' };
  const headline = (extra: string) => ({ ...markup, description: `${note('headline')} ${extra}`.trim() });

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: SCHEMA_ID,
    title: 'TkMWorks resume JSON',
    description:
      'Every key becomes a header, every nested key a sub-header, every value the text beneath it. Only "name" is required; any other key is allowed and becomes a section.',
    type: 'object',
    required: ['name'],
    properties: {
      $schema: { type: 'string', description: note('"$schema", "version"') },
      version: { description: note('"$schema", "version"') },
      name: { ...markup, minLength: 1, description: note('name') },
      [MASTHEAD_HEADLINE_KEYS[0]]: headline(''),
      [MASTHEAD_HEADLINE_KEYS[1]]: headline('(Used as the headline when "headline" is absent.)'),
      [MASTHEAD_HEADLINE_KEYS[2]]: headline('(Used as the headline when neither "headline" nor "role" is present.)'),
      location: { ...markup, description: note('location') },
      contact: { $ref: '#/$defs/contact' },
    },
    additionalProperties: { $ref: '#/$defs/section' },
    $defs: {
      markup: {
        type: 'string',
        maxLength: LIMITS.maxString,
        description: 'Text with optional inline markup: <bold>…</bold>, <italic>…</italic>, <underline>…</underline> and [label](https://…) links.',
      },
      contact: {
        type: 'object',
        description: note('contact'),
        minProperties: 1,
        maxProperties: COMPACT_MAX_ENTRIES,
        additionalProperties: { type: ['string', 'number', 'boolean', 'null'], maxLength: COMPACT_MAX_LEN, pattern: '^[^\\n]*$' },
      },
      section: {
        description: 'The value of a section header: text, a list, or nested keys.',
        anyOf: [
          markup,
          { type: ['number', 'boolean', 'null'] },
          { type: 'array', items: { anyOf: [markup, { type: ['number', 'boolean'] }, { $ref: '#/$defs/object' }] } },
          { $ref: '#/$defs/object' },
        ],
      },
      object: {
        type: 'object',
        description: 'An object in a list is an item when it has a "title" or "name"; otherwise its keys become sub-headers. Any key not listed here is allowed.',
        properties: {
          title: { ...markup, description: itemNote('title  or  name') },
          name: { ...markup, description: itemNote('title  or  name') },
          from: { type: ['string', 'number', 'null'], description: itemNote('from, to') },
          to: { type: ['string', 'number', 'null'], description: itemNote('from, to') },
          current: { type: 'boolean', description: itemNote('current') },
          ...Object.fromEntries(TEXT_KEYS.map((k) => [k, { ...markup, description: itemNote(TEXT_KEYS.join(', ')) }])),
        },
        additionalProperties: { $ref: '#/$defs/section' },
      },
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/resume.schema.json');
  writeFileSync(out, JSON.stringify(buildSchema(), null, 2) + '\n');
  console.log(`wrote ${out}`);
}
