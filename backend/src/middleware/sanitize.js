// Two defences applied to every request before it reaches a route:
//  1. NoSQL injection: object keys that start with "$" or contain "." are removed.
//  2. XSS: HTML in text fields is removed (stored text can never become markup in a browser).

// Removes HTML (script/style with their content, comments, and any tag, even an unclosed one) but keeps
// ordinary text exactly as typed: "5 < 6", "pain > 5", "O'Neil & Sons" stay unchanged. A "<" that is not followed
// by a letter, "/", "!" or "?" cannot start a tag in a browser, so it is plain text. Repeats until nothing changes,
// so "<<b>script>" cannot turn into a tag after the inner one is removed.
function stripHtml(input) {
  let prev;
  let out = input;
  do {
    prev = out;
    out = out
      .replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
      .replace(/<!--[\s\S]*?(-->|$)/g, '')
      .replace(/<[!?][^>]*(>|$)/g, '')
      .replace(/<\/?[a-zA-Z][^>]*(>|$)/g, '');
  } while (out !== prev);
  return out;
}

const RAW_KEYS = new Set(['password', 'confirmPassword', 'number', 'cvv', 'expiry']); // never rewritten

const clean = (value) => {
  if (typeof value === 'string') return stripHtml(value);
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = RAW_KEYS.has(k) && typeof v === 'string' ? v : clean(v);
    }
    return out;
  }
  return value;
};

const noSqlKeys = (value) => {
  if (Array.isArray(value)) return value.map(noSqlKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = noSqlKeys(v);
    }
    return out;
  }
  return value;
};

module.exports = function sanitize(req, res, next) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) req.body = clean(req.body);
  if (req.query) req.query = noSqlKeys(req.query);
  if (req.params) req.params = noSqlKeys(req.params);
  next();
};
module.exports.clean = clean;
module.exports.stripHtml = stripHtml;
