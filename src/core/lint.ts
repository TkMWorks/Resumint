import { ITEM_TITLE_KEYS, isCompactMap, isMetaKey, isPlainObject } from './conventions';
import type { Json, JsonObject } from './types';

/**
 * Friendly, NON-blocking hints. The renderer accepts any JSON object, so none of these stop a PDF
 * from being built; they point at the places where the result probably isn't what the author meant.
 */
export function lintResume(data: unknown): string[] {
  if (!isPlainObject(data as Json)) return [];
  const root = data as JsonObject;
  const hints: string[] = [];

  if (typeof root.name !== 'string' || !root.name.trim()) {
    hints.push('Missing required key "name": the masthead will have no title.');
  }
  if (root.contact !== undefined && root.contact !== null && !(isPlainObject(root.contact) && isCompactMap(root.contact))) {
    hints.push('"contact" should be a flat object of short values (max 12 entries, 120 characters each). As written it becomes an ordinary section instead of the masthead line.');
  }

  const hasTitle = (o: JsonObject) => ITEM_TITLE_KEYS.some((k) => typeof o[k] === 'string' && (o[k] as string).trim() !== '');

  const walk = (v: Json, path: string): void => {
    if (Array.isArray(v)) {
      const objects = v.filter(isPlainObject);
      const titled = objects.filter(hasTitle).length;
      if (objects.length > 1 && titled > 0 && titled < objects.length) {
        const missing = v.flatMap((x, i) => (isPlainObject(x) && !hasTitle(x) ? [i] : []));
        hints.push(`${path}: item(s) ${missing.join(', ')} have no "title" or "name", so they render as plain sub-sections while their siblings render as items.`);
      }
      v.forEach((x, i) => walk(x, `${path}[${i}]`));
    } else if (isPlainObject(v)) {
      const keys = Object.keys(v).filter((k) => !isMetaKey(k));
      if (keys.length > 1 && keys.some((k) => /^\d+$/.test(k))) {
        hints.push(`${path || 'top level'}: keys like "2022" are always ordered before other keys, whatever their position in the file. Prefix them (e.g. "y2022") to keep your order.`);
      }
      if (hasTitle(v) && ('to' in v || 'current' in v) && !('from' in v)) {
        hints.push(`${path}: "to"/"current" only form a date range when "from" is present; without it they are shown as plain values.`);
      }
      for (const [k, x] of Object.entries(v)) if (!isMetaKey(k)) walk(x, path ? `${path}.${k}` : k);
    }
  };
  walk(root, '');
  return hints;
}
