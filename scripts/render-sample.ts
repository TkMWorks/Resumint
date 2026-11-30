/**
 * Render a JSON file to PDF in Node using the exact same renderer and theme as the web app.
 *   npm run sample -- samples/example.json out/example.pdf [classic|compact]
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pdfmake from 'pdfmake';
import { renderResume } from '../src/core/render';
import { parseResumeText } from '../src/core/validate';
import { classic } from '../src/themes/classic';
import { compact } from '../src/themes/compact';
import { FONT_FILES } from '../src/fonts/families';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fontsDir = resolve(root, 'src/fonts');

export function configureNodeFonts(): void {
  const fonts = Object.fromEntries(
    Object.entries(FONT_FILES).map(([family, files]) => [
      family,
      Object.fromEntries(Object.entries(files).map(([style, file]) => [style, resolve(fontsDir, file)])),
    ]),
  );
  pdfmake.setFonts(fonts);
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((p: string) => resolve(p).startsWith(fontsDir) && p.endsWith('.ttf'));
}

const THEMES = { classic, compact } as const;

export async function renderFileToBuffer(
  jsonPath: string,
  theme: keyof typeof THEMES = 'classic',
): Promise<{ buffer: Buffer; warnings: string[] }> {
  configureNodeFonts();
  const { docDefinition, warnings } = renderResume(parseResumeText(readFileSync(jsonPath, 'utf8')), THEMES[theme]);
  const buffer = await pdfmake.createPdf(docDefinition).getBuffer();
  return { buffer: Buffer.from(buffer), warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input = 'samples/example.json', output = 'out/example.pdf', theme = 'classic'] = process.argv.slice(2);
  if (!(theme in THEMES)) throw new Error(`unknown theme "${theme}" (classic | compact)`);
  mkdirSync(dirname(resolve(output)), { recursive: true });
  const { buffer, warnings } = await renderFileToBuffer(resolve(input), theme as keyof typeof THEMES);
  (await import('node:fs')).writeFileSync(resolve(output), buffer);
  warnings.forEach((w) => console.warn('warning:', w));
  console.log(`wrote ${output} (${buffer.length} bytes)`);
}
