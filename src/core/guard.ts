/**
 * Hostname lock: a deterrent against casual mirrors, not a security boundary.
 * Anyone who patches this check gets the app; everyone who just copies the files does not.
 * Outside a browser (Node scripts, tests) there is no location, so the check passes.
 */
const ALLOWED = ['resumint.websites.tkmworks.co.in', 'localhost', '127.0.0.1', '[::1]'];

export function hostAllowed(): boolean {
  if (typeof location === 'undefined') return true;
  const h = location.hostname.toLowerCase();
  return ALLOWED.includes(h);
}
