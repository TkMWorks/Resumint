import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { parseInline, InlineError } from '../src/core/inline';
import { labelFor } from '../src/core/labels';
import { parseResumeText, validateResume } from '../src/core/validate';
import { renderResume } from '../src/core/render';
import { ResumeError } from '../src/core/types';
import { classic } from '../src/themes/classic';
import { compact } from '../src/themes/compact';
import { renderFileToBuffer } from '../scripts/render-sample';

/** Personal résumés live in samples/private (gitignored). Tests that need them are skipped on a fresh clone. */
const HAVE_PRIVATE = existsSync(new URL('../samples/private/tushar-resume.json', import.meta.url));
const privateSuite = describe.skipIf(!HAVE_PRIVATE);
// describe.skipIf still runs the describe body to collect tests, so a missing private file must not throw here.
const sample = (name: string) => { try { return readFileSync(new URL(`../samples/${name}`, import.meta.url), 'utf8'); } catch { return '{"name":"skipped"}'; } };

/** Flatten pdfmake nodes into plain text, in order, for assertions. */
function texts(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node && typeof node === 'object') {
    const n = node as Record<string, unknown>;
    if ('text' in n) return [Array.isArray(n.text) ? n.text.flatMap(texts).join('') : String(n.text)];
    return [...texts(n.stack), ...texts(n.content), ...texts(n.columns), ...texts(n.ul)];
  }
  return typeof node === 'string' ? [node] : [];
}

describe('inline markup', () => {
  it('parses bold, italic, underline and nesting', () => {
    const { runs } = parseInline('a <bold>b <italic>c</italic></bold> d');
    expect(runs).toEqual([
      { text: 'a ' },
      { text: 'b ', bold: true },
      { text: 'c', bold: true, italics: true },
      { text: ' d' },
    ]);
  });

  it('parses markdown links and keeps surrounding text', () => {
    const { runs } = parseInline('see [TechBytes](https://techbytes.tkmworks.co.in/) now');
    expect(runs[1]).toEqual({ text: 'TechBytes', link: 'https://techbytes.tkmworks.co.in/' });
    expect(runs).toHaveLength(3);
  });

  it('refuses unsafe link schemes but keeps the label', () => {
    const { runs, warnings } = parseInline('[x](javascript:alert(1)) [y](file:///etc/passwd)');
    expect(runs.every((r) => !r.link)).toBe(true);
    expect(warnings).toHaveLength(2);
  });

  it('autolinks bare URLs only when asked, trimming trailing punctuation', () => {
    expect(parseInline('https://a.dev/x.').runs.some((r) => r.link)).toBe(false);
    const { runs } = parseInline('go to https://a.dev/x.', { autolink: true });
    expect(runs.find((r) => r.link)?.link).toBe('https://a.dev/x');
    expect(runs.at(-1)?.text).toBe('.');
  });

  it('reports unclosed and stray tags with a position', () => {
    expect(() => parseInline('x <bold>y')).toThrow(InlineError);
    expect(() => parseInline('x </bold>')).toThrow(/unexpected/);
  });

  it('leaves ordinary angle brackets alone', () => {
    expect(parseInline('a < b > c').runs).toEqual([{ text: 'a < b > c' }]);
  });
});

describe('labels', () => {
  it.each([
    ['about', 'About'],
    ['yearsIT', 'Years IT'],
    ['snake_case_key', 'Snake case key'],
    ['linkedin', 'LinkedIn'],
    ['Already A Phrase', 'Already A Phrase'],
  ])('%s -> %s', (k, v) => expect(labelFor(k)).toBe(v));
});

describe('validation', () => {
  it('rejects non-objects and bad JSON', () => {
    expect(() => validateResume([])).toThrow(ResumeError);
    expect(() => parseResumeText('{nope')).toThrow(/not valid JSON/);
  });
  it('limits depth and reports the path', () => {
    let deep: unknown = 'x';
    for (let i = 0; i < 12; i++) deep = { k: deep };
    expect(() => validateResume(deep)).toThrow(/deeper/);
  });
});

privateSuite('renderer: your profile.json', () => {
  const { docDefinition, warnings } = renderResume(JSON.parse(sample('private/profile.json')), classic);
  const all = texts(docDefinition.content);

  it('has no warnings', () => expect(warnings).toEqual([]));

  it('builds the masthead from name, role, location and leftover scalars', () => {
    expect(all[0]).toBe('Tushar Kanti Mishra');
    expect(all[1]).toBe('AWS DevOps Engineer');
    expect(all[2]).toBe('Bhubaneswar, Odisha  ·  Years IT: 14  ·  Years AWS: 6');
  });

  it('orders sections as in the file and ignores $schema/version', () => {
    const heads = all.filter((t) => /^[A-Z ]+$/.test(t) && t.length > 3 && t.length < 20);
    expect(heads).toEqual(['ABOUT', 'SKILLS', 'CERTIFICATIONS', 'CAREER', 'LINKS']);
    expect(all.join('\n')).not.toContain('$schema');
    expect(all).not.toContain('VERSION');
    expect(all).not.toContain('Version');
  });

  it('turns from/to/current into a date range', () => {
    expect(all).toContain('Tata Consultancy Services  ·  2026 – Present');
    expect(all).toContain('Altus Group India Limited  ·  2023 – 2026');
  });

  it('renders links as compact labelled lines with real links', () => {
    expect(all).toContain('LinkedIn: https://www.linkedin.com/in/tushar-kanti-mishra-05b147129');
  });
});

describe('renderer: example.json (markup, nesting, compact maps)', () => {
  const { docDefinition, warnings } = renderResume(JSON.parse(sample('example.json')), classic);
  const all = texts(docDefinition.content);

  it('renders bold markup into runs, not literal tags', () => {
    expect(warnings).toEqual([]);
    expect(all.join('\n')).not.toMatch(/<\/?bold>/);
    expect(JSON.stringify(docDefinition.content)).toContain('"bold":true');
  });

  it('puts nested keys under sub-headers', () => {
    expect(all).toContain('Highlights');
    expect(all).toContain('English: Fluent'); // a flat map of short values becomes "Label: value" lines
  });

  it('puts contact values and top-level numbers on the facts line', () => {
    const facts = all.find((t) => t.includes('asha@example.com')) ?? '';
    expect(facts).toContain('Pune, India');
    expect(facts).toContain('Years Experience: 8');
  });
});

describe('renderer: regressions', () => {
  it('keeps a short top-level string as a section and parses its markup', () => {
    const { docDefinition } = renderResume({ name: 'A', about: 'Short <bold>bio</bold>.' }, classic);
    const all = texts(docDefinition.content);
    expect(all).toContain('ABOUT');
    expect(all).toContain('Short bio.');
    expect(JSON.stringify(docDefinition.content)).toContain('"bold":true');
  });

  it('reports malformed markup with the JSON path instead of rendering it literally', () => {
    expect(() => renderResume({ about: 'x <bold>never closed' }, classic)).toThrow(/about: <bold> is never closed/);
    expect(() => renderResume({ career: [{ title: 'T', summary: 'y </italic>' }] }, classic)).toThrow(/career\[0\]\.summary/);
  });
});

const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page[^s]/g) ?? []).length;
const samplePath = (n: string) => new URL(`../samples/${n}`, import.meta.url).pathname;

privateSuite('compact theme', () => {
  const { docDefinition, warnings } = renderResume(JSON.parse(sample('private/tushar-resume.json')), compact);
  const all = texts(docDefinition.content);

  it('renders the full resume without warnings and without stray markup', () => {
    expect(warnings).toEqual([]);
    expect(all.join('\n')).not.toMatch(/<\/?(bold|italic|underline)>|\]\(http/);
  });

  it('folds name+detail items into one "Name: detail" run, with the name bold', () => {
    expect(all).toContain('AWS Cloud: EC2, RDS, Lambda, Fargate, DynamoDB, S3, SNS, SQS, EventBridge, EKS; multi-account strategy, high availability and disaster recovery; Azure (migration, multi-cloud DR)');
    expect(JSON.stringify(docDefinition.content)).toContain('{"text":"AWS Cloud","bold":true}');
  });

  it('draws Highlights as bullets without a sub-header', () => {
    expect(all).not.toContain('Highlights');
    expect(JSON.stringify(docDefinition.content)).toContain('"ul":[');
  });

  it('puts title and dates on one row for roles and certifications', () => {
    expect(all).toContain('Assistant Consultant');
    expect(all).toContain('Tata Consultancy Services (Bhubaneswar, India)  ·  July 2026 – Present');
    expect(all).toContain('Anthropic  ·  2026');
  });

  it('keeps every bullet: same text as the classic render, just laid out differently', () => {
    const classicAll = texts(renderResume(JSON.parse(sample('private/tushar-resume.json')), classic).docDefinition.content).join(' ');
    for (const bullet of ['Mentoring & Team Leadership: ', 'Root Cause Analysis & Solution Design: ', 'Recognition: ']) {
      expect(all.some((t) => t.startsWith(bullet))).toBe(true);
      expect(classicAll).toContain(bullet);
    }
  });
});

privateSuite('page budget (real PDFs)', () => {
  it('compact fits tushar-resume.json in 2 pages', async () => {
    const { buffer } = await renderFileToBuffer(samplePath('private/tushar-resume.json'), 'compact');
    expect(pages(buffer)).toBeLessThanOrEqual(2);
  }, 30_000);

  it('classic is unchanged by the refactor: 4 pages for the same file, 2 for profile.json', async () => {
    expect(pages((await renderFileToBuffer(samplePath('private/tushar-resume.json'), 'classic')).buffer)).toBe(4);
    expect(pages((await renderFileToBuffer(samplePath('private/profile.json'), 'classic')).buffer)).toBe(2);
  }, 30_000);
});

privateSuite('end to end in Node', () => {
  it('produces a real PDF from profile.json', async () => {
    const { buffer } = await renderFileToBuffer(new URL('../samples/private/profile.json', import.meta.url).pathname);
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(10_000);
  }, 30_000);
});
