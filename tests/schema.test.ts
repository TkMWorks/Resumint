import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { buildSchema } from '../scripts/build-schema';
import { ITEM_TITLE_KEYS, MASTHEAD_HEADLINE_KEYS, TEXT_KEYS } from '../src/core/conventions';
import { lintResume } from '../src/core/lint';

const SAMPLES = ['../samples/example.json', ...['profile', 'tushar-resume'].map((n) => `../samples/private/${n}.json`).filter((f) => existsSync(new URL(f, import.meta.url)))];
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const schema = buildSchema();
const validate = new Ajv2020({ allowUnionTypes: true }).compile(schema);

describe('generated JSON Schema', () => {
  it('is up to date with the committed public/resume.schema.json (run `npm run schema`)', () => {
    expect(JSON.parse(read('../public/resume.schema.json'))).toEqual(schema);
  });

  it.each(SAMPLES)('accepts %s', (f) => {
    const ok = validate(JSON.parse(read(f)));
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it('requires only "name" at the top level', () => {
    expect(schema.required).toEqual(['name']);
    expect(validate({ name: 'A' })).toBe(true);
    expect(validate({ name: 'A', Anything: ['goes', { title: 'T' }], Nested: { deep: { er: 'ok' } } })).toBe(true);
    expect(validate({ headline: 'no name' })).toBe(false);
    expect(validate({ name: '' })).toBe(false);
    expect(validate({ name: 42 })).toBe(false);
  });

  it('rejects a contact that cannot be a masthead line, and mistyped item fields', () => {
    expect(validate({ name: 'A', contact: { nested: { a: 1 } } })).toBe(false);
    expect(validate({ name: 'A', contact: { long: 'x'.repeat(121) } })).toBe(false);
    expect(validate({ name: 'A', S: [{ title: 'T', current: 'yes' }] })).toBe(false);
    expect(validate({ name: 'A', S: [{ title: 'T', from: true }] })).toBe(false);
  });

  it('documents every key the renderer treats specially (cannot drift from conventions.ts)', () => {
    const defs = schema.$defs as Record<string, { properties: Record<string, unknown> }>;
    for (const k of MASTHEAD_HEADLINE_KEYS) expect(schema.properties).toHaveProperty(k);
    for (const k of [...ITEM_TITLE_KEYS, ...TEXT_KEYS, 'from', 'to', 'current']) expect(defs.object?.properties).toHaveProperty(k);
  });
});

describe('lint hints (non-blocking)', () => {
  it('is silent for the real samples', () => {
    for (const f of SAMPLES) {
      expect(lintResume(JSON.parse(read(f)))).toEqual([]);
    }
  });

  it('flags a missing name', () => {
    expect(lintResume({ about: 'x' })[0]).toMatch(/Missing required key "name"/);
  });

  it('flags a contact that will not render as the masthead line', () => {
    expect(lintResume({ name: 'A', contact: { a: { b: 1 } } })[0]).toMatch(/"contact" should be a flat object/);
  });

  it('flags mixed titled/untitled items, with indexes', () => {
    const h = lintResume({ name: 'A', Jobs: [{ title: 'T' }, { company: 'X' }, { title: 'U' }] });
    expect(h).toHaveLength(1);
    expect(h[0]).toMatch(/Jobs: item\(s\) 1 have no "title" or "name"/);
  });

  it('flags integer-like keys and a "to" without "from"', () => {
    expect(lintResume({ name: 'A', Years: { '2022': 'a', '2021': 'b' } })[0]).toMatch(/Years: keys like "2022"/);
    expect(lintResume({ name: 'A', J: [{ title: 'T', to: 2020 }] })[0]).toMatch(/J\[0\]: "to"\/"current" only form a date range/);
  });
});
