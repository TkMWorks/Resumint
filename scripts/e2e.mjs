// Browser tests. Drives BOTH servers a person would run:
//   - `vite` (dev, what `npm start` gives you)
//   - the PRODUCTION build (obfuscated, with the real CSP) via `vite preview`
// in headless Chrome, and fails on any console error, CSP violation or failed request.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const fail = (m) => problems.push(m);

async function serve(args, port, env = {}) {
  const child = spawn('npx', ['vite', ...args, '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, env: { ...process.env, ...env } });
  for (let i = 0; i < 80; i++) { try { await fetch(`http://localhost:${port}/`); return child; } catch { await wait(500); } }
  throw new Error(`server on ${port} did not start`);
}
const stop = (c) => { try { process.kill(-c.pid); } catch {} };

// The PDF's /Author is a plain ASCII string in an indirect object; it carries the resume's `name`.
const pdfAuthor = (page) => page.evaluate(async () => {
  const txt = new TextDecoder('latin1').decode(await window.__lastBlob.arrayBuffer());
  const ref = txt.match(/\/Author (\d+) 0 R/);
  if (!ref) return null;
  const obj = txt.match(new RegExp(`\\n${ref[1]} 0 obj\\n\\(([^)]*)\\)`));
  return obj ? obj[1] : null;
});

async function suite(base, label, { full }) {
  const log = (...a) => console.log(`[${label}]`, ...a);
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--host-resolver-rules=MAP evil.example 127.0.0.1, MAP resumint.websites.tkmworks.co.in 127.0.0.1'] });
  try {
    const page = await browser.newPage();
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) fail(`[${label}] console.${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => fail(`[${label}] pageerror: ${e.message}`));
    page.on('requestfailed', (r) => { if (r.url().startsWith('blob:') && r.failure()?.errorText === 'net::ERR_ABORTED') return; fail(`[${label}] requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
    await page.evaluateOnNewDocument(() => {
      const orig = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (b) => { if (b.type === 'application/pdf' || b.size > 0) window.__lastBlob = b; return orig(b); };
    });
    await page.goto(base, { waitUntil: 'networkidle0' });

    const done = (re = /Done/) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#status')?.textContent ?? ''), { timeout: 30000 }, re.source);
    const input = await page.$('#file');
    const blobSize = () => page.evaluate(() => window.__lastBlob?.size ?? 0);
    const change = async (action) => { const prev = await blobSize(); await action(); await page.waitForFunction((p) => (window.__lastBlob?.size ?? 0) !== p, { timeout: 30000 }, prev); };
    const pagesOf = () => page.evaluate(async () => (new TextDecoder('latin1').decode(await window.__lastBlob.arrayBuffer()).match(/\/Type \/Page[^s]/g) ?? []).length);

    // 1) built-in example
    await page.click('#sample'); await done();
    log('example ->', await page.$eval('#status', (e) => e.textContent));

    // 2) JSON guide tab: required / optional fields are explained
    await page.click('#tab-guide');
    await page.waitForSelector('#guide table', { timeout: 10000 });
    const guide = await page.evaluate(() => ({
      tables: document.querySelectorAll('#guide table').length,
      required: [...document.querySelectorAll('#guide .badge.required')].map((e) => e.closest('tr').querySelector('code').textContent),
      oneOf: [...document.querySelectorAll('#guide .badge.one-of')].map((e) => e.closest('tr').querySelector('code').textContent),
      optional: document.querySelectorAll('#guide .badge.optional').length,
    }));
    log('guide ->', JSON.stringify(guide));
    if (guide.tables < 4 || guide.required.join() !== 'name' || !guide.oneOf.some((k) => k.includes('title')) || guide.optional < 8) fail(`[${label}] guide content unexpected: ${JSON.stringify(guide)}`);

    // 3) sample download -> edit -> re-upload round trip
    const href = await page.$eval('#dl-sample', (a) => a.getAttribute('href'));
    const sample = JSON.parse(await (await fetch(new URL(href, base))).text());
    if (!sample.$schema || !sample.name) fail(`[${label}] downloaded sample lacks $schema/name`);
    sample.name = 'Edited Person';
    writeFileSync('/tmp/edited.json', JSON.stringify(sample, null, 2));
    await page.click('#tab-preview');
    await change(() => input.uploadFile('/tmp/edited.json'));
    const author = await pdfAuthor(page);
    log('edited sample re-uploaded -> PDF author:', JSON.stringify(author));
    if (author !== 'Edited Person') fail(`[${label}] edit did not reach the PDF (author=${author})`);

    // 4) hint for a missing required key, but the PDF is still built
    writeFileSync('/tmp/noname.json', JSON.stringify({ About: 'only a paragraph' }));
    await change(() => input.uploadFile('/tmp/noname.json'));
    const hints = await page.$eval('#warnings', (e) => e.textContent);
    log('no-name file ->', await page.$eval('#status', (e) => e.textContent), '| hint:', /Missing required key "name"/.test(hints));
    if (!/Missing required key "name"/.test(hints)) fail(`[${label}] missing-name hint not shown`);

    // 5) compare every layout side by side
    await page.click('#sample'); await done();
    await page.click('#tab-compare');
    await page.waitForFunction(() => document.querySelectorAll('#compare-grid iframe').length === 2, { timeout: 30000 });
    const caps = await page.$$eval('#compare-grid figcaption', (els) => els.map((e) => e.textContent));
    log('compare ->', caps.join(' | '));
    if (caps.join() !== 'Classic,Compact') fail(`[${label}] compare captions: ${caps}`);
    await page.click('#tab-preview');

    // 6) the schema file is served and is the generated one
    const schema = await (await fetch(new URL('/resume.schema.json', base))).json();
    log('schema served ->', schema.title, '| required:', JSON.stringify(schema.required));
    if (JSON.stringify(schema.required) !== '["name"]') fail(`[${label}] schema.required`);

    // 7) bad markup is a path-bearing error, not a crash
    writeFileSync('/tmp/bad.json', '{"name":"A","about": "x <bold>never closed"}');
    await input.uploadFile('/tmp/bad.json');
    await page.waitForFunction(() => document.querySelector('#status')?.className.includes('err'), { timeout: 15000 });
    log('bad input ->', await page.$eval('#status', (e) => e.textContent));

    const havePrivate = existsSync('samples/private/tushar-resume.json');
    if (full && !havePrivate) log('samples/private/tushar-resume.json not found: skipping page-count check');
    if (full) {
      // 8) classic vs compact page counts on the real resume
      if (havePrivate) {
      await change(() => input.uploadFile('samples/private/tushar-resume.json'));
      const classicPages = await pagesOf();
      await page.select('#theme', 'compact');
      await page.waitForFunction(() => /Done/.test(document.querySelector('#status')?.textContent ?? ''));
      await wait(1500);
      const compactPages = await pagesOf();
      log(`tushar-resume.json pages: classic=${classicPages}, compact=${compactPages}`);
      if (compactPages > 2 || classicPages <= compactPages) fail(`[${label}] unexpected page counts classic=${classicPages} compact=${compactPages}`);
      }

      // 9) hostname guard
      const guarded = await browser.newPage();
      await guarded.goto(`http://evil.example:${new URL(base).port}/`, { waitUntil: 'networkidle0' }).catch(() => {});
      const txt = (await guarded.$eval('body', (b) => b.textContent)).trim().slice(0, 60);
      log('non-allowed host ->', JSON.stringify(txt));
      if (!/not authorised/.test(txt)) fail(`[${label}] hostname guard did not stop the app: ${txt}`);

      // the real production hostname must be allowed
      const real = await browser.newPage();
      await real.goto(`http://resumint.websites.tkmworks.co.in:${new URL(base).port}/`, { waitUntil: 'networkidle0' });
      const ok = await real.$eval('body', (b) => b.textContent.includes('Drop a .json file'));
      log('production hostname ->', ok ? 'app runs' : 'BLOCKED');
      if (!ok) fail(`[${label}] app did not start on resumint.websites.tkmworks.co.in`);
    }
  } finally { await browser.close(); }
}

let dev, prod;
try {
  prod = await serve(['preview'], 4173, { E2E: '1' });
  await suite('http://localhost:4173/', 'production build', { full: true });
  dev = await serve([], 5174);
  await suite('http://localhost:5174/', 'dev server', { full: false });
} catch (e) { fail(`e2e: ${e.stack}`); }
finally { stop(prod ?? {}); stop(dev ?? {}); }

console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'OK: no console errors, CSP violations or failed requests in either server');
process.exit(problems.length ? 1 : 0);
