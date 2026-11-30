// Post-build: obfuscate only OUR chunks (core renderer, hostname guard, themes).
// Vendor code (pdfmake) is public anyway and obfuscating it just costs size and speed.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const dir = new URL('../dist/assets/', import.meta.url).pathname;
const targets = readdirSync(dir).filter((f) => /^(core|tpl-[^/]+)-[\w-]+\.js$/.test(f));
if (!targets.length) throw new Error('obfuscate: no core/tpl chunks found in dist/assets, check manualChunks');

for (const file of targets) {
  const path = join(dir, file);
  const before = readFileSync(path, 'utf8');
  const out = JavaScriptObfuscator.obfuscate(before, {
    target: 'browser',
    sourceType: 'module',
    compact: true,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false, // keep module import/export bindings intact
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.8,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    splitStrings: true,
    splitStringsChunkLength: 8,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.35,
    deadCodeInjection: false, // size cost, little gain
    selfDefending: false, // breaks under minifiers/CSP, trivially bypassed
    debugProtection: false, // hostile to users, trivially bypassed
    transformObjectKeys: false, // we index JSON by key; do not touch property names
    unicodeEscapeSequence: false,
  }).getObfuscatedCode();
  writeFileSync(path, out);
  console.log(`obfuscated ${file}: ${before.length} -> ${out.length} bytes`);
}
