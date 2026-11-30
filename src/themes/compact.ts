import type { Theme } from '../core/types';

/**
 * Same data, fewer lines: tighter margins and type, "Name: detail" runs for skills and projects,
 * title and dates on one row for roles and certifications, and real bullets for `Highlights`.
 */
export const compact: Theme = {
  name: 'Compact',
  page: { size: 'A4', margins: [36, 30, 36, 28] },
  fonts: { body: 'Inter', heading: 'InterHeading' },
  colors: { text: '#1a1d23', muted: '#5b6472', accent: '#1f4fd8', rule: '#cfd5df', link: '#1f4fd8' },
  sizes: { name: 21, headline: 9.4, h1: 9, h2: 9, h3: 8.6, h4: 8.4, body: 8.8, meta: 8 },
  h1Uppercase: true,
  layout: 'compact',
  bulletKeys: ['highlights', 'bullets'],
  spacing: { lineHeight: 1.18, h1Top: 9, h2Top: 5, h3Top: 4, itemTop: 5, bodyBottom: 2.5, metaBottom: 1, ruleGap: [1.5, 4] },
};

export default compact;
