import type { Json, JsonObject } from './types';

/**
 * The few key names the renderer treats specially. This is the single source of truth:
 * render.ts, lint.ts, the on-site guide and the generated JSON Schema all read from here.
 */
export const MASTHEAD_HEADLINE_KEYS = ['headline', 'role', 'title'] as const;
export const ITEM_TITLE_KEYS = ['title', 'name'] as const;
export const TEXT_KEYS = ['detail', 'description', 'summary', 'about', 'text'] as const;
export const IGNORED_ROOT_KEYS = ['version'] as const;
export const COMPACT_MAX_LEN = 120;
export const COMPACT_MAX_ENTRIES = 12;

export const LIMITS = {
  maxBytes: 256 * 1024,
  maxDepth: 8,
  maxNodes: 5000,
  maxString: 10_000,
} as const;

export type Scalar = string | number | boolean;
export const isScalar = (v: Json | undefined): v is Scalar => ['string', 'number', 'boolean'].includes(typeof v);
/** Keys starting with `$` (e.g. "$schema") are metadata and never rendered. */
export const isMetaKey = (k: string) => k.startsWith('$');
export const isPlainObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A flat map of short values renders as compact "Label: value" lines (and is what `contact` must be). */
export function isCompactMap(obj: JsonObject): boolean {
  const entries = Object.entries(obj).filter(([k, v]) => !isMetaKey(k) && v !== null);
  return (
    entries.length > 0 &&
    entries.length <= COMPACT_MAX_ENTRIES &&
    entries.every(([, v]) => isScalar(v) && (typeof v !== 'string' || (v.length <= COMPACT_MAX_LEN && !v.includes('\n'))))
  );
}
