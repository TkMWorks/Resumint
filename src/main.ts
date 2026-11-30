import { hostAllowed } from './core/guard';
import { ResumeError } from './core/types';
import { parseResumeText } from './core/validate';
import { renderResume } from './core/render';
import { lintResume } from './core/lint';
import exampleUrl from '../samples/example.json?url';

if (!hostAllowed()) {
  document.body.textContent = 'This copy of the app is not authorised to run.';
  throw new Error('host not allowed');
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const drop = $<HTMLLabelElement>('drop');
const fileInput = $<HTMLInputElement>('file');
const sampleBtn = $<HTMLButtonElement>('sample');
const downloadBtn = $<HTMLButtonElement>('download');
const themeSel = $<HTMLSelectElement>('theme');
const status = $<HTMLParagraphElement>('status');
const warningsEl = $<HTMLUListElement>('warnings');
const preview = $<HTMLIFrameElement>('preview');
const empty = $<HTMLDivElement>('empty');
const compareGrid = $<HTMLDivElement>('compare-grid');
const compareEmpty = $<HTMLDivElement>('compare-empty');
const guideEl = $<HTMLElement>('guide');
const dlSample = $<HTMLAnchorElement>('dl-sample');
dlSample.href = exampleUrl;

// ---------- layouts ----------
// Each theme is its own lazy chunk, so only the ones in use are downloaded.
// Add a theme = one file in src/themes + one line here; it then appears in the picker's data,
// in the Compare tab and in the Node script.
const THEMES = {
  classic: () => import('./themes/classic').then((m) => m.classic),
  compact: () => import('./themes/compact').then((m) => m.compact),
} as const;
type ThemeKey = keyof typeof THEMES;
const themeKey = (): ThemeKey => (themeSel.value in THEMES ? (themeSel.value as ThemeKey) : 'classic');

async function buildFor(key: ThemeKey, data: unknown) {
  const [theme, { buildPdfBlob }] = await Promise.all([THEMES[key](), import('./pdf')]);
  const { docDefinition, warnings } = renderResume(data, theme);
  return { blob: await buildPdfBlob(docDefinition), warnings, label: theme.name };
}

// ---------- state ----------
type View = 'preview' | 'compare' | 'guide';
let view: View = 'preview';
let last: { text: string; name: string } | undefined; // raw file, so a layout change can rebuild
let data: unknown; // last successfully parsed JSON
let runId = 0;
let compareFor = -1; // runId the compare grid was built for
let blobUrl: string | undefined;
let compareUrls: string[] = [];
let downloadName = 'resume.pdf';
let guideReady = false;

function say(msg: string, kind: '' | 'err' | 'ok' = '') {
  status.textContent = msg;
  status.className = `status ${kind}`.trim();
}

function listNotes(notes: string[]) {
  warningsEl.replaceChildren(
    ...notes.map((n) => {
      const li = document.createElement('li');
      li.textContent = n;
      return li;
    }),
  );
}

// ---------- tabs ----------
const TABS: View[] = ['preview', 'compare', 'guide'];
async function setView(v: View) {
  view = v;
  for (const t of TABS) {
    $(`pane-${t}`).hidden = t !== v;
    $(`tab-${t}`).setAttribute('aria-selected', String(t === v));
  }
  if (v === 'guide' && !guideReady) {
    const { renderGuide } = await import('./guide');
    renderGuide(guideEl, { sample: exampleUrl, schema: '/resume.schema.json' });
    guideReady = true;
  }
  if (v === 'compare') await renderCompare();
}
TABS.forEach((t) => $(`tab-${t}`).addEventListener('click', () => setView(t)));
$('open-guide').addEventListener('click', () => setView('guide'));

// ---------- compare every layout ----------
async function renderCompare() {
  if (data === undefined) {
    compareEmpty.hidden = false;
    compareGrid.replaceChildren();
    return;
  }
  compareEmpty.hidden = true;
  if (compareFor === runId) return; // already current
  const mine = runId;
  const keys = Object.keys(THEMES) as ThemeKey[];
  try {
    const built = await Promise.all(keys.map((k) => buildFor(k, data)));
    if (mine !== runId) return;
    compareUrls.forEach((u) => URL.revokeObjectURL(u));
    compareUrls = built.map((b) => URL.createObjectURL(b.blob));
    compareGrid.replaceChildren(
      ...built.map((b, i) => {
        const fig = document.createElement('figure');
        const cap = document.createElement('figcaption');
        cap.textContent = b.label;
        const frame = document.createElement('iframe');
        frame.title = `${b.label} layout preview`;
        frame.src = compareUrls[i] as string;
        fig.append(cap, frame);
        return fig;
      }),
    );
    compareFor = mine;
  } catch (e) {
    say(`Could not build the comparison: ${(e as Error).message}`, 'err');
  }
}

// ---------- generate ----------
async function generate(text: string, baseName: string) {
  const mine = ++runId;
  last = { text, name: baseName };
  say('Building PDF…');
  listNotes([]);
  try {
    const parsed = parseResumeText(text);
    const key = themeKey();
    const { blob, warnings } = await buildFor(key, parsed);
    if (mine !== runId) return; // a newer file superseded this one

    data = parsed;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(blob);
    preview.src = blobUrl;
    preview.hidden = false;
    empty.hidden = true;
    const base = baseName.replace(/\.json$/i, '') || 'resume';
    downloadName = key === 'classic' ? `${base}.pdf` : `${base}-${key}.pdf`;
    downloadBtn.disabled = false;
    say(`Done · ${(blob.size / 1024).toFixed(0)} KB`, 'ok');
    listNotes([...warnings, ...lintResume(parsed).map((h) => `Hint: ${h}`)]);
    if (view === 'compare') await renderCompare();
  } catch (e) {
    if (mine !== runId) return;
    downloadBtn.disabled = true;
    say(e instanceof ResumeError ? e.message : `Something went wrong: ${(e as Error).message}`, 'err');
  }
}

async function loadFile(file: File | undefined) {
  if (!file) return;
  await generate(await file.text(), file.name);
}

themeSel.addEventListener('change', () => last && generate(last.text, last.name));
fileInput.addEventListener('change', () => loadFile(fileInput.files?.[0]));
drop.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  loadFile(e.dataTransfer?.files[0]);
});
sampleBtn.addEventListener('click', async () => {
  const res = await fetch(exampleUrl);
  await generate(await res.text(), 'example.json');
});
downloadBtn.addEventListener('click', () => {
  if (!blobUrl) return;
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = downloadName;
  a.click();
});
