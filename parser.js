/**
 * parser.js – MathVerse Math Engine
 * Preprocess → Compile → Evaluate → Classify
 */

const SCOPE_HEADER = `
  'use strict';
  const {sin,cos,tan,asin,acos,atan,atan2,sinh,cosh,tanh,
         log2,exp,pow,sqrt,cbrt,abs,floor,ceil,round,
         sign,max,min,hypot,PI,E} = Math;
  const ln    = Math.log;
  const log   = Math.log10;
  const log10 = Math.log10;
  const pi    = Math.PI;
  const e     = Math.E;
  const cot   = v => 1/Math.tan(v);
  const sec   = v => 1/Math.cos(v);
  const csc   = v => 1/Math.sin(v);
  const cosec = v => 1/Math.sin(v);
  const theta = t;
  try { return (`;
const SCOPE_TAIL = `); } catch(_){ return NaN; }`;

/**
 * Preprocess raw user input into valid JS math expression
 */
function preprocess(raw) {
  let s = raw.trim();

  // Unicode symbols
  s = s.replace(/π/g, 'pi').replace(/θ/g, 't').replace(/∞/g, '1e308');
  s = s.replace(/[×·]/g, '*').replace(/÷/g, '/');
  s = s.replace(/−/g, '-');

  // |expr| → abs(expr)  (simple non-nested)
  s = s.replace(/\|([^|]+)\|/g, 'abs($1)');

  // √x or √(expr)
  s = s.replace(/√\s*/g, 'sqrt');

  // Exponent: ^ → **
  s = s.replace(/\^/g, '**');

  // "sin x" → "sin(x)"  (single token after function name)
  s = s.replace(
    /\b(sin|cos|tan|cot|sec|csc|cosec|asin|acos|atan|log|ln|exp|sqrt|abs|floor|ceil|round|sign)\s+([a-zA-Z_]\w*|[\d.]+)/gi,
    '$1($2)'
  );

  // Implicit multiplication: 2x, 2( — skip e in scientific notation 1e5
  s = s.replace(/([\d]+(?:\.[\d]*)?(?:e[+\-]?[\d]+)?)([a-df-zA-DF-Z_(])/g, '$1*$2');

  // )( → )*(
  s = s.replace(/\)\s*\(/g, ')*(');

  return s;
}

// Cache compiled functions for performance
const fnCache = new Map();

/**
 * Compile an expression string into a callable function
 */
function compileFn(expr) {
  if (fnCache.has(expr)) return fnCache.get(expr);
  try {
    const body = SCOPE_HEADER + preprocess(expr) + SCOPE_TAIL;
    const fn = new Function('x', 'y', 't', body);
    fnCache.set(expr, fn);
    return fn;
  } catch (_) {
    fnCache.set(expr, null);
    return null;
  }
}

/**
 * Evaluate an expression at given x, y, t values
 */
function evalAt(expr, x = 0, y = 0, t = 0) {
  const fn = compileFn(expr);
  if (!fn) return NaN;
  try {
    const v = fn(x, y, t);
    return typeof v === 'number' ? v : NaN;
  } catch (_) {
    return NaN;
  }
}

/**
 * Classify input into an equation type descriptor
 * Returns: { type, ... } or null
 */
function classify(raw) {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();

  // x = number → vertical line
  const vm = s.match(/^x\s*=\s*(.+)$/i);
  if (vm) {
    const val = evalAt(vm[1].trim());
    if (isFinite(val)) return { type: 'vertical', val };
  }

  // y = expr → function or horizontal line
  const ym = s.match(/^y\s*=\s*(.+)$/i);
  if (ym) {
    const rhs = ym[1].trim();
    if (!/\by\b/i.test(rhs)) {
      if (/\bx\b/i.test(rhs)) return { type: 'function', expr: rhs };
      const val = evalAt(rhs);
      return isFinite(val)
        ? { type: 'horizontal', val }
        : { type: 'function', expr: rhs };
    }
  }

  // Contains "=" → implicit  f(x,y) = g(x,y)
  const eqIdx = s.indexOf('=');
  if (eqIdx !== -1) {
    const lhs = s.slice(0, eqIdx).trim();
    const rhs = s.slice(eqIdx + 1).trim();
    return { type: 'implicit', lhs, rhs };
  }

  // Contains y → treat as implicit = 0
  if (/\by\b/i.test(s)) return { type: 'implicit', lhs: s, rhs: '0' };

  // Default: plain function y = f(x)
  return { type: 'function', expr: s };
}

/**
 * Validate an expression — returns error message string or null if ok
 */
function validateExpr(raw) {
  if (!raw || !raw.trim()) return 'Expression cannot be empty.';
  const info = classify(raw);
  if (!info) return 'Could not understand that expression.';

  if (info.type === 'function') {
    const sample = evalAt(info.expr, 1);
    if (isNaN(sample) && !isFinite(sample)) {
      // Try a few more points before failing
      const ok = [-1, 2, 0.5, Math.PI / 2].some(x => isFinite(evalAt(info.expr, x)));
      if (!ok) return 'Expression seems invalid (evaluates to NaN everywhere).';
    }
  }
  return null;
}

// Export via global (no bundler)
window.MathParser = { preprocess, compileFn, evalAt, classify, validateExpr };
