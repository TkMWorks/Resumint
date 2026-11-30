import { FONT_FILES } from './fonts/families';
import type { PdfNode } from './core/types';

import interRegular from './fonts/Inter_400Regular.ttf?url';
import interRegularItalic from './fonts/Inter_400Regular_Italic.ttf?url';
import interSemiBold from './fonts/Inter_600SemiBold.ttf?url';
import interSemiBoldItalic from './fonts/Inter_600SemiBold_Italic.ttf?url';
import interBold from './fonts/Inter_700Bold.ttf?url';

const FONT_URLS: Record<string, string> = {
  'Inter_400Regular.ttf': interRegular,
  'Inter_400Regular_Italic.ttf': interRegularItalic,
  'Inter_600SemiBold.ttf': interSemiBold,
  'Inter_600SemiBold_Italic.ttf': interSemiBoldItalic,
  'Inter_700Bold.ttf': interBold,
};

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let ready: Promise<typeof import('pdfmake').default> | undefined;

/** Load pdfmake and the fonts once, on first use, so the landing view stays light. */
function engine() {
  ready ??= (async () => {
    const [{ default: pdfmake }, ...files] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      ...Object.entries(FONT_URLS).map(async ([name, url]) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`could not load font ${name}`);
        return [name, toBase64(await res.arrayBuffer())] as const;
      }),
    ]);
    pdfmake.addVirtualFileSystem(Object.fromEntries(files));
    pdfmake.setFonts(FONT_FILES as unknown as Record<string, Record<string, string>>);
    pdfmake.setUrlAccessPolicy(() => false);
    return pdfmake;
  })();
  ready.catch(() => (ready = undefined));
  return ready;
}

export async function buildPdfBlob(doc: PdfNode): Promise<Blob> {
  const pdfmake = await engine();
  const out = pdfmake.createPdf(doc);
  if (!out.getBlob) throw new Error('pdfmake browser build is missing getBlob');
  return out.getBlob();
}
