/** Anything JSON.parse can produce. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** A pdfmake node. Kept loose on purpose: pdfmake's own typings lag its releases. */
export type PdfNode = Record<string, unknown>;

/** Inline run produced by the markup parser. */
export interface Run {
  text: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  link?: string;
}

export interface Theme {
  name: string;
  page: { size: 'A4' | 'LETTER'; margins: [number, number, number, number] };
  /** pdfmake font family names; the font files themselves are wired in fonts.ts */
  fonts: { body: string; heading: string };
  colors: { text: string; muted: string; accent: string; rule: string; link: string };
  sizes: { name: number; headline: number; h1: number; h2: number; h3: number; h4: number; body: number; meta: number };
  h1Uppercase: boolean;
  /** 'compact' folds items onto fewer lines (see renderItem); 'comfortable' is the airy default. */
  layout: 'comfortable' | 'compact';
  /** Compact only: keys (case-insensitive) whose arrays of text render as header-less bullet lists. */
  bulletKeys: string[];
  spacing: {
    lineHeight: number;
    h1Top: number;
    h2Top: number;
    h3Top: number;
    itemTop: number;
    bodyBottom: number;
    metaBottom: number;
    /** gap above and below the rule under a level-1 header */
    ruleGap: [number, number];
  };
}

export interface RenderResult {
  docDefinition: PdfNode;
  warnings: string[];
}

export class ResumeError extends Error {
  constructor(message: string, public readonly path: string = '') {
    super(path ? `${path}: ${message}` : message);
    this.name = 'ResumeError';
  }
}
