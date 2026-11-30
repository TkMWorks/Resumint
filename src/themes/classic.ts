import type { Theme } from '../core/types';

/** A theme is just data: colours, sizes and font families per header level. */
export const classic: Theme = {
  name: 'Classic',
  page: { size: 'A4', margins: [48, 42, 48, 42] },
  fonts: { body: 'Inter', heading: 'InterHeading' },
  colors: { text: '#1a1d23', muted: '#5b6472', accent: '#1f4fd8', rule: '#cfd5df', link: '#1f4fd8' },
  sizes: { name: 25, headline: 11.5, h1: 10, h2: 10, h3: 9.5, h4: 9, body: 9.5, meta: 8.5 },
  h1Uppercase: true,
  layout: 'comfortable',
  bulletKeys: [],
  spacing: { lineHeight: 1.3, h1Top: 12, h2Top: 8, h3Top: 6, itemTop: 6, bodyBottom: 4, metaBottom: 2, ruleGap: [2, 5] },
};

export default classic;
