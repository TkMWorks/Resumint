import { parseInline, InlineError } from './inline';
import { labelFor } from './labels';
import { hostAllowed } from './guard';
import { isObject, validateResume } from './validate';
import {
  COMPACT_MAX_LEN,
  IGNORED_ROOT_KEYS,
  ITEM_TITLE_KEYS,
  MASTHEAD_HEADLINE_KEYS,
  TEXT_KEYS,
  isCompactMap,
  isMetaKey,
  isScalar,
  type Scalar,
} from './conventions';
import { ResumeError, type Json, type JsonObject, type PdfNode, type RenderResult, type Run, type Theme } from './types';

/**
 * Generic JSON -> PDF outline renderer.
 *
 *   key          -> header (depth sets the level)
 *   string       -> paragraph (inline markup allowed)
 *   [strings]    -> one paragraph each
 *   [objects]    -> one block per item (see renderItem)
 *   {short map}  -> compact "Label: value" lines
 *   {anything}   -> its keys become sub-headers
 *
 * No schema. Order of headers = order of keys in the file.
 */

const A4_WIDTH = 595.28;
const LETTER_WIDTH = 612;


interface Ctx {
  theme: Theme;
  warnings: string[];
}


// ---------- inline helpers ----------

function toPdfRun(r: Run, t: Theme): PdfNode {
  return {
    text: r.text,
    ...(r.bold && { bold: true }),
    ...(r.italics && { italics: true }),
    ...(r.underline && { decoration: 'underline' }),
    ...(r.link && { link: r.link, color: t.colors.link, decoration: 'underline' }),
  };
}

function runsFor(src: string, ctx: Ctx, path: string, autolink = false): PdfNode[] {
  try {
    const { runs, warnings } = parseInline(src, { autolink });
    warnings.forEach((w) => ctx.warnings.push(`${path}: ${w}`));
    return runs.map((r) => toPdfRun(r, ctx.theme));
  } catch (e) {
    if (e instanceof InlineError) throw new ResumeError(`${e.message} (character ${e.offset})`, path);
    throw e;
  }
}

function para(src: string, style: string, ctx: Ctx, path: string, autolink = false): PdfNode {
  const runs = runsFor(src, ctx, path, autolink);
  return { text: runs.length ? runs : ' ', style };
}

function joinRuns(parts: PdfNode[][], sep: string): PdfNode[] {
  return parts.flatMap((p, i) => (i ? [{ text: sep }, ...p] : p));
}

const scalarText = (v: Scalar): string => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));

// ---------- layout helpers ----------

function pageWidth(t: Theme) {
  return (t.page.size === 'A4' ? A4_WIDTH : LETTER_WIDTH) - t.page.margins[0] - t.page.margins[2];
}

function header(label: string, depth: number, ctx: Ctx): PdfNode[] {
  const lvl = Math.min(depth, 4);
  const text = lvl === 1 && ctx.theme.h1Uppercase ? label.toUpperCase() : label;
  const nodes: PdfNode[] = [{ text, style: `h${lvl}` }];
  if (lvl === 1) {
    nodes.push({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: pageWidth(ctx.theme), y2: 0, lineWidth: 0.6, lineColor: ctx.theme.colors.rule }],
      margin: [0, ctx.theme.spacing.ruleGap[0], 0, ctx.theme.spacing.ruleGap[1]],
    });
  }
  return nodes;
}

/** Keep the first few nodes on one page, so a header is never stranded at the bottom. */
const together = (nodes: PdfNode[]): PdfNode => (nodes.length === 1 ? (nodes[0] as PdfNode) : { unbreakable: true, stack: nodes });

function section(key: string, value: Json, depth: number, ctx: Ctx, path: string): PdfNode[] {
  const body = renderBlock(value, depth, ctx, path);
  if (!body.length) return [];
  return [together([...header(labelFor(key), depth, ctx), body[0] as PdfNode]), ...body.slice(1)];
}

// ---------- values ----------

function renderBlock(v: Json, depth: number, ctx: Ctx, path: string): PdfNode[] {
  if (v === null) return [];
  if (isScalar(v)) return [para(scalarText(v), 'body', ctx, path)];
  if (Array.isArray(v)) {
    return v.flatMap((el, i) => {
      const p = `${path}[${i}]`;
      return isObject(el) ? renderItem(el, depth, ctx, p) : renderBlock(el, depth, ctx, p);
    });
  }
  return renderObject(v, depth, ctx, path);
}

function renderObject(obj: JsonObject, depth: number, ctx: Ctx, path: string): PdfNode[] {
  const entries = Object.entries(obj).filter(([k, v]) => !isMetaKey(k) && v !== null);
  if (isCompactMap(obj)) {
    return entries.map(([k, v]) => ({
      text: [{ text: `${labelFor(k)}: `, bold: true }, ...runsFor(scalarText(v as Scalar), ctx, `${path}.${k}`, true)],
      style: 'body',
    }));
  }
  return entries.flatMap(([k, v]) => section(k, v, depth + 1, ctx, `${path}.${k}`));
}

/**
 * An object inside an array.
 *  - with a `title`/`name` string: that is the item's heading line. The remaining short
 *    scalars share one muted line ("Company · 2023 – 2026"), long text keys become
 *    paragraphs, and anything nested becomes sub-headers.
 *  - without one: it is rendered like any other object.
 */
function renderItem(obj: JsonObject, depth: number, ctx: Ctx, path: string): PdfNode[] {
  const titleKey = (ITEM_TITLE_KEYS as readonly string[]).find((k) => typeof obj[k] === 'string' && (obj[k] as string).trim() !== '');
  if (!titleKey) return renderObject(obj, depth, ctx, path);

  const t = ctx.theme;
  const compact = t.layout === 'compact';
  const titleRuns = runsFor(obj[titleKey] as string, ctx, `${path}.${titleKey}`);
  const title: PdfNode[] = titleRuns.length ? titleRuns : [{ text: ' ' }];
  const metaParts: PdfNode[][] = [];
  const paragraphs: PdfNode[] = [];
  const nested: PdfNode[] = [];
  const hasFrom = 'from' in obj && obj.from !== null;

  for (const [k, v] of Object.entries(obj)) {
    if (k === titleKey || isMetaKey(k) || v === null) continue;
    const p = `${path}.${k}`;
    if (hasFrom && (k === 'to' || k === 'current')) continue;
    if (k === 'from' && hasFrom) {
      const from = scalarText(v as Scalar);
      const to = obj.to !== null && obj.to !== undefined ? scalarText(obj.to as Scalar) : obj.current === true ? 'Present' : '';
      const range = to && to !== from ? `${from} – ${to}` : from;
      metaParts.push([{ text: range }]);
    } else if (typeof v === 'boolean') {
      continue;
    } else if (typeof v === 'number') {
      metaParts.push([{ text: String(v) }]);
    } else if (typeof v === 'string') {
      if ((TEXT_KEYS as readonly string[]).includes(k) || v.length > COMPACT_MAX_LEN || v.includes('\n')) paragraphs.push(para(v, 'body', ctx, p));
      else metaParts.push(runsFor(v, ctx, p, true));
    } else if (compact && t.bulletKeys.includes(k.toLowerCase()) && Array.isArray(v) && v.every(isScalar)) {
      nested.push(bulletList(v as Scalar[], ctx, p));
    } else {
      nested.push(...section(k, v, depth + 2, ctx, p));
    }
  }

  // Compact: an item that is only a name plus one paragraph reads as "Name: detail".
  if (compact && !metaParts.length && paragraphs.length === 1 && !nested.length) {
    const text = (paragraphs[0] as PdfNode).text;
    const detail = Array.isArray(text) ? (text as PdfNode[]) : [{ text: String(text) }];
    return [{ text: [...title.map((r) => ({ ...r, bold: true })), { text: ': ', bold: true }, ...detail], style: 'body' }];
  }

  const lead: PdfNode[] = [];
  const metaRuns = joinRuns(metaParts, '  ·  ');
  if (compact && metaParts.length) {
    // Title left, the muted line right, on one row.
    lead.push({
      columns: [
        { text: title, style: 'itemRow', width: '*' },
        { text: metaRuns, style: 'metaRow', width: 'auto', alignment: 'right' },
      ],
      columnGap: 10,
      margin: [0, t.spacing.itemTop, 0, 1],
    });
  } else {
    lead.push({ text: title, style: 'itemTitle' });
    if (metaParts.length) lead.push({ text: metaRuns, style: 'meta' });
  }
  if (paragraphs.length) lead.push(paragraphs.shift() as PdfNode);
  else if (nested[0] !== undefined && 'ul' in nested[0]) lead.push(nested.shift() as PdfNode); // keep the row with its bullets
  return [together(lead), ...paragraphs, ...nested];
}

function bulletList(items: Scalar[], ctx: Ctx, path: string): PdfNode {
  return {
    ul: items.map((s, i) => ({ text: runsFor(scalarText(s), ctx, `${path}[${i}]`), style: 'bullet' })),
    markerColor: ctx.theme.colors.accent,
    margin: [0, 1, 0, ctx.theme.spacing.bodyBottom],
  };
}

// ---------- masthead ----------

function masthead(data: JsonObject, ctx: Ctx): { nodes: PdfNode[]; consumed: Set<string> } {
  const consumed = new Set<string>();
  const nodes: PdfNode[] = [];
  const str = (k: string) => (typeof data[k] === 'string' && (data[k] as string).trim() ? (data[k] as string) : undefined);

  const name = str('name');
  if (name) {
    consumed.add('name');
    nodes.push(para(name, 'name', ctx, 'name'));
  }
  const headKey = (MASTHEAD_HEADLINE_KEYS as readonly string[]).find((k) => str(k));
  if (headKey) {
    consumed.add(headKey);
    nodes.push(para(str(headKey) as string, 'headline', ctx, headKey));
  }

  // Facts line: location, contact values, then any other top-level scalars as "Label: value".
  const facts: PdfNode[][] = [];
  if (str('location')) {
    consumed.add('location');
    facts.push(runsFor(str('location') as string, ctx, 'location'));
  }
  const contact = data.contact;
  if (isObject(contact) && isCompactMap(contact)) {
    consumed.add('contact');
    for (const [k, v] of Object.entries(contact)) {
      if (v !== null && !isMetaKey(k)) facts.push(runsFor(scalarText(v as Scalar), ctx, `contact.${k}`, true));
    }
  }
  // Only numbers and booleans (yearsIT: 14) are folded into the facts line. Strings, however short,
  // stay as ordinary sections so `"about": "..."` gets its header and its inline markup is parsed.
  for (const [k, v] of Object.entries(data)) {
    if (consumed.has(k) || isMetaKey(k) || (IGNORED_ROOT_KEYS as readonly string[]).includes(k) || (typeof v !== 'number' && typeof v !== 'boolean')) continue;
    consumed.add(k);
    facts.push([{ text: `${labelFor(k)}: ${scalarText(v)}` }]);
  }
  if (facts.length) nodes.push({ text: joinRuns(facts, '  ·  '), style: 'facts' });

  return { nodes, consumed };
}

// ---------- entry point ----------

export function renderResume(data: unknown, theme: Theme): RenderResult {
  if (!hostAllowed()) throw new ResumeError('this copy of the app is not authorised to run');
  validateResume(data);

  const ctx: Ctx = { theme, warnings: [] };
  const { nodes: head, consumed } = masthead(data, ctx);
  const body = Object.entries(data)
    .filter(([k, v]) => !consumed.has(k) && !isMetaKey(k) && k !== 'version' && v !== null)
    .flatMap(([k, v]) => section(k, v, 1, ctx, k));

  const c = theme.colors;
  const s = theme.sizes;
  const sp = theme.spacing;
  const name = typeof data.name === 'string' ? data.name : 'Resume';

  const docDefinition: PdfNode = {
    pageSize: theme.page.size,
    pageMargins: theme.page.margins,
    info: { title: `${name} – Resume`, author: name, creator: 'TkMWorks Resume', producer: 'TkMWorks Resume' },
    defaultStyle: { font: theme.fonts.body, fontSize: s.body, color: c.text, lineHeight: theme.spacing.lineHeight },
    styles: {
      name: { font: theme.fonts.heading, fontSize: s.name, color: c.text, margin: [0, 0, 0, 2] },
      headline: { fontSize: s.headline, color: c.accent, bold: true, margin: [0, 0, 0, 4] },
      facts: { fontSize: s.meta + 0.5, color: c.muted, margin: [0, 0, 0, 6] },
      h1: { font: theme.fonts.heading, fontSize: s.h1, color: c.accent, characterSpacing: 1, margin: [0, sp.h1Top, 0, 0] },
      h2: { bold: true, fontSize: s.h2, margin: [0, sp.h2Top, 0, 2] },
      h3: { bold: true, fontSize: s.h3, color: c.muted, margin: [0, sp.h3Top, 0, 2] },
      h4: { bold: true, fontSize: s.h4, color: c.muted, margin: [0, 4, 0, 1] },
      itemTitle: { bold: true, fontSize: s.h2, margin: [0, sp.itemTop, 0, 0] },
      itemRow: { bold: true, fontSize: s.h2 },
      meta: { fontSize: s.meta, color: c.muted, margin: [0, 1, 0, sp.metaBottom] },
      metaRow: { fontSize: s.meta, color: c.muted, margin: [0, 0.6, 0, 0] },
      body: { margin: [0, 0, 0, sp.bodyBottom] },
      bullet: { margin: [0, 0, 0, 0.8] },
    },
    content: [...head, ...body],
  };

  return { docDefinition, warnings: ctx.warnings };
}
