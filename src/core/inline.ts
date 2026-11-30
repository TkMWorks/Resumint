import type { Run } from './types';

/**
 * Tiny inline-markup grammar. Deliberately NOT HTML: there is no DOM, no attributes,
 * no innerHTML anywhere. We tokenise straight into text runs.
 *
 *   <bold>..</bold>  <italic>..</italic>  <underline>..</underline>   (nestable)
 *   [label](https://example.com)                                     (http, https, mailto only)
 *   https://bare.url                                                 (only when autolink is on)
 */

export class InlineError extends Error {
  constructor(message: string, public readonly offset: number) {
    super(message);
    this.name = 'InlineError';
  }
}

export interface InlineResult {
  runs: Run[];
  warnings: string[];
}

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

const TAG = String.raw`<(\/?)(bold|italic|underline)>`;
const MD_LINK = String.raw`\[([^\]\n]+)\]\(([^)\s]+)\)`;
const BARE_URL = String.raw`(https?:\/\/[^\s<]+)`;

export function parseInline(src: string, opts: { autolink?: boolean } = {}): InlineResult {
  const re = new RegExp(`${TAG}|${MD_LINK}${opts.autolink ? '|' + BARE_URL : ''}`, 'gi');
  const open = { bold: 0, italic: 0, underline: 0 };
  const stack: Array<keyof typeof open> = [];
  const runs: Run[] = [];
  const warnings: string[] = [];

  const style = (): Omit<Run, 'text' | 'link'> => ({
    ...(open.bold > 0 && { bold: true }),
    ...(open.italic > 0 && { italics: true }),
    ...(open.underline > 0 && { underline: true }),
  });
  const push = (text: string, extra: Partial<Run> = {}) => {
    if (text) runs.push({ text, ...style(), ...extra });
  };

  let last = 0;
  for (const m of src.matchAll(re)) {
    const at = m.index ?? 0;
    push(src.slice(last, at));
    last = at + m[0].length;

    if (m[2]) {
      const name = m[2].toLowerCase() as keyof typeof open;
      if (m[1]) {
        if (open[name] === 0) throw new InlineError(`unexpected </${name}>`, at);
        open[name]--;
        stack.splice(stack.lastIndexOf(name), 1);
      } else {
        open[name]++;
        stack.push(name);
      }
    } else if (m[3] !== undefined) {
      const url = m[4] as string;
      if (SAFE_LINK.test(url)) push(m[3], { link: url });
      else {
        warnings.push(`link "${url}" ignored: only http, https and mailto are allowed`);
        push(m[3]);
      }
    } else if (m[5]) {
      // Trim trailing punctuation that is almost never part of the URL.
      const url = m[5].replace(/[.,;:!?)\]]+$/, '');
      push(url, { link: url });
      push(m[5].slice(url.length));
    }
  }
  push(src.slice(last));

  if (stack.length) throw new InlineError(`<${stack[stack.length - 1]}> is never closed`, src.length);
  return { runs, warnings };
}
