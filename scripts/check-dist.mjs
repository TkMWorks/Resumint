// Pre-publish gate for dist/. Runs in CI before upload and again on the exact bytes to be published.
// Models the websites router: a request path whose last segment has no dot is an SPA route and
// is answered with the app's index.html; anything else must be a real file under sites/<app>/.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const HOST = 'resumint.websites.tkmworks.co.in';
const problems = [];
const fail = (m) => problems.push(m);

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
if (!existsSync(join(DIST, 'index.html'))) { console.error(`${DIST}/index.html missing: build first`); process.exit(1); }
const files = walk(DIST).map((p) => relative(DIST, p).split('\\').join('/'));
const text = (f) => readFileSync(join(DIST, f), 'utf8');
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);

// Personal-data patterns. Generic ones always run; your own (name, phone, e-mail: one regex per line)
// live in samples/private/pii.txt, which is gitignored, so this public script carries none of them.
const GENERIC = [/\b[\w.+-]+@(?!example\.(com|org)\b)[\w-]+\.[a-z]{2,}\b/i, /\+\d{1,3}[\s-]?(?!90000[\s-]?00000)\d{5}[\s-]?\d{5}\b/] // the sample's fictional +91-90000-00000 is allowed;
const OWN = existsSync('samples/private/pii.txt')
  ? readFileSync('samples/private/pii.txt', 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => new RegExp(l, 'i'))
  : [];
const PII = [...GENERIC, ...OWN];

// 1) nothing personal or debuggable ships
if (files.some((f) => f.endsWith('.map'))) fail('source maps in dist');
for (const f of files) {
  if (/private|profile/i.test(f)) fail(`suspicious file name in dist: ${f}`);
  if (TEXT.has(extname(f))) { const hit = PII.find((r) => r.test(text(f))); if (hit) fail(`possible personal data in ${f} (pattern ${hit})`); }
}
const jsons = files.filter((f) => f.endsWith('.json'));
if (jsons.some((f) => !['resume.schema.json'].includes(f) && !/^assets\/example-[\w-]+\.json$/.test(f))) {
  fail(`unexpected JSON in dist: ${jsons.join(', ')}`);
}

// 2) the page carries its own CSP (the platform sends none), first thing in <head>, and has no inline script
const html = text('index.html');
const head = html.slice(html.indexOf('<head>') + 6);
if (!/^\s*<meta http-equiv="Content-Security-Policy"/i.test(head)) fail('CSP <meta> is not the first element in <head>');
const csp = ((html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i) ?? [])[1] ?? '').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
for (const need of ["default-src 'none'", "script-src 'self'", "base-uri 'none'", "form-action 'none'"]) if (!csp.includes(need)) fail(`CSP lacks ${need}`);
if (/unsafe-inline|unsafe-eval|\*/.test(csp)) fail('CSP is too loose');
if (/frame-ancestors/.test(csp)) fail('frame-ancestors is ignored in a <meta> CSP; remove it');
if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html)) fail('inline <script> in index.html would be blocked by the CSP');
if (/\sstyle="/i.test(html)) fail('inline style attribute in index.html would be blocked by the CSP');

// 3) every file the page references exists under the router's rules
const refs = [...html.matchAll(/(?:src|href)="([^"#?]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith('/'));
const resolve = (path) => {
  const last = path.split('/').pop() ?? '';
  if (!last.includes('.')) return 'index.html';      // SPA route (also "/")
  return path.replace(/^\//, '');
};
for (const r of refs) if (!files.includes(resolve(r))) fail(`index.html references ${r}, which is not in dist`);
for (const need of ['resume.schema.json', 'favicon.svg']) if (!files.includes(need)) fail(`${need} missing`);
for (const p of ['/', '/anything/without/a/dot', '/guide']) if (resolve(p) !== 'index.html') fail(`router model: ${p}`);

// 4) the schema points at the real host
try {
  const id = JSON.parse(text('resume.schema.json')).$id;
  if (id !== `https://${HOST}/resume.schema.json`) fail(`schema $id is ${id}`);
} catch (e) { fail(`resume.schema.json unreadable: ${e.message}`); }

// 5) hashed assets only inside assets/ (publish-site.sh serves that folder as immutable for a year)
for (const f of files.filter((f) => f.startsWith('assets/'))) if (!/-[A-Za-z0-9_-]{6,}\.\w+$/.test(f)) fail(`assets/ file without a content hash: ${f}`);

const size = files.reduce((n, f) => n + statSync(join(DIST, f)).size, 0);
console.log(problems.length ? `check-dist FAILED (${problems.length}):\n - ${problems.join('\n - ')}` : `check-dist OK: ${files.length} files, ${(size / 1024).toFixed(0)} KB`);
process.exit(problems.length ? 1 : 0);
