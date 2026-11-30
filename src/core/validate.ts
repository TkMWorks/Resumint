import { ResumeError, type Json, type JsonObject } from './types';
import { LIMITS } from './conventions';

export { LIMITS };

export function isObject(v: Json | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Parse the raw file text. Errors are phrased for the person who wrote the JSON. */
export function parseResumeText(text: string): unknown {
  if (text.length > LIMITS.maxBytes) {
    throw new ResumeError(`file is too large (limit ${LIMITS.maxBytes / 1024} KB)`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new ResumeError(`not valid JSON (${(e as Error).message})`);
  }
}

/**
 * There is no schema: any JSON object is a resume. We only enforce structure and size,
 * so a hostile or accidental file cannot make the renderer do unbounded work.
 */
export function validateResume(data: unknown): asserts data is JsonObject {
  if (!isObject(data as Json)) throw new ResumeError('the top level must be a JSON object { ... }');

  let nodes = 0;
  const walk = (v: Json, depth: number, path: string): void => {
    if (++nodes > LIMITS.maxNodes) throw new ResumeError(`too many values (limit ${LIMITS.maxNodes})`, path);
    if (depth > LIMITS.maxDepth) throw new ResumeError(`nested deeper than ${LIMITS.maxDepth} levels`, path);
    if (typeof v === 'string') {
      if (v.length > LIMITS.maxString) throw new ResumeError(`text longer than ${LIMITS.maxString} characters`, path);
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, depth + 1, `${path}[${i}]`));
    } else if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, depth + 1, path ? `${path}.${k}` : k);
    }
  };
  walk(data as JsonObject, 0, '');
}
