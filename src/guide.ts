import { ITEM_FIELDS, LIMIT_DOCS, MAPPING, MARKUP, MINIMAL_EXAMPLE, NEED_LABEL, ROOT_FIELDS, TYPICAL_EXAMPLE, type FieldDoc } from './schema/fields';

/**
 * Builds the "JSON guide" tab from the same field docs that generate resume.schema.json.
 * DOM APIs only (textContent / createElement): no innerHTML, so it stays CSP-clean.
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** `backticked` spans become <code>. */
function rich(parent: HTMLElement, text: string): HTMLElement {
  text.split('`').forEach((part, i) => {
    if (!part) return;
    parent.append(i % 2 ? el('code', undefined, part) : document.createTextNode(part));
  });
  return parent;
}

function table(headers: string[], rows: Array<Array<string | HTMLElement>>): HTMLTableElement {
  const t = el('table');
  const head = el('tr');
  headers.forEach((h) => head.append(el('th', undefined, h)));
  const thead = el('thead');
  thead.append(head);
  t.append(thead);
  const body = el('tbody');
  for (const r of rows) {
    const tr = el('tr');
    r.forEach((cell) => {
      const td = el('td');
      if (typeof cell === 'string') rich(td, cell);
      else td.append(cell);
      tr.append(td);
    });
    body.append(tr);
  }
  t.append(body);
  return t;
}

function fieldTable(fields: FieldDoc[]): HTMLElement {
  return table(
    ['Key', 'Type', 'Need', 'What it does'],
    fields.map((f) => [el('code', undefined, f.key), f.type, el('span', `badge ${f.need}`, NEED_LABEL[f.need]), f.note]),
  );
}

function code(text: string): HTMLElement {
  const pre = el('pre');
  pre.append(el('code', undefined, text));
  return pre;
}

export function renderGuide(root: HTMLElement, urls: { sample: string; schema: string }): void {
  root.replaceChildren();

  root.append(el('h2', undefined, 'The JSON format'));
  root.append(
    rich(
      el('p'),
      'There is no fixed template: the structure of your JSON is the structure of your résumé. Only `name` is required. Everything else is optional, and any key you add becomes a section.',
    ),
  );
  root.append(el('h3', undefined, 'Smallest valid file'), code(MINIMAL_EXAMPLE));
  root.append(el('h3', undefined, 'A typical entry'), code(TYPICAL_EXAMPLE));

  root.append(el('h2', undefined, 'Top-level keys'), fieldTable(ROOT_FIELDS));
  root.append(el('h2', undefined, 'Items inside a list'));
  root.append(rich(el('p'), 'An object inside a list (a job, a certification, a degree) is drawn as an item when it has a `title` or a `name`. These keys have special meaning inside it:'));
  root.append(fieldTable(ITEM_FIELDS));

  root.append(el('h2', undefined, 'How values are drawn'), table(['JSON', 'Becomes'], MAPPING.map((m) => [m.json, m.becomes])));
  root.append(el('h2', undefined, 'Inline formatting'), rich(el('p'), 'Allowed inside any text value:'));
  root.append(table(['Write', 'Result'], MARKUP.map((m) => [el('code', undefined, m.syntax), m.result])));

  root.append(el('h2', undefined, 'Limits'));
  const ul = el('ul');
  LIMIT_DOCS.forEach((l) => ul.append(el('li', undefined, l)));
  root.append(ul);

  root.append(el('h2', undefined, 'Edit and re-upload'));
  const ol = el('ol');
  [
    'Download the sample JSON and open it in any text editor.',
    'Change the text, add or delete keys. The headers follow your keys, in your order.',
    'Drop the file back onto the page. The preview rebuilds instantly; hints appear if something looks unintended.',
    'Pick a layout (Classic or Compact), then download the PDF.',
  ].forEach((s) => ol.append(el('li', undefined, s)));
  root.append(ol);
  root.append(
    rich(
      el('p'),
      'Using VS Code or another editor with JSON Schema support? The sample already points `$schema` at the published schema, so you get autocomplete and warnings while you type. Hints in this app are advice, not errors: any JSON object builds a PDF.',
    ),
  );

  const links = el('p', 'links');
  const a = el('a', 'linkbtn', 'Download sample JSON');
  a.href = urls.sample;
  a.download = 'resume-sample.json';
  const b = el('a', 'linkbtn', 'Download JSON Schema');
  b.href = urls.schema;
  b.download = 'resume.schema.json';
  links.append(a, b);
  root.append(links);
}
