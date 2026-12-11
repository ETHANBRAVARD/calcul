'use strict';
/* Générateurs de questions, réglages intégrés. Écrit sans syntaxe récente
   (pas de ?. ni ??) pour rester compatible avec les anciens iPhone. */

// Générateur pseudo-aléatoire reproductible à partir d'une seed texte.
function seedToRng(seed) {
  var h = 2166136261 >>> 0;
  for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  var a = h >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function ri(rng, r) { var lo = Math.min(r[0], r[1]), hi = Math.max(r[0], r[1]); return lo + Math.floor(rng() * (hi - lo + 1)); }

var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
function sup(n) { return String(n).split('').map(function (c) { return SUP[c]; }).join(''); }

// Affichage à la française : virgule décimale, espace fine pour les milliers (≥ 10 000).
function fmtNum(x, d) {
  d = d || 0;
  var neg = x < 0, s = Math.abs(x).toFixed(d), parts = s.split('.');
  var ent = parts[0];
  if (ent.length > 4) ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (neg ? '−' : '') + ent + (parts[1] ? ',' + parts[1] : '');
}
function n(x) { return fmtNum(x, 0); }

// Définition des opérations. params : valeurs par défaut ; un tableau [min, max] est une plage,
// un nombre est un entier simple. d = nombre de décimales attendues.
var OPS = {
  add: { label: 'Addition', sym: '+', params: { a: [2, 100], b: [2, 100], neg: false, shuffle: false, notriv: false, carry: false, dec: false },
    gen: function (r, p) {
      for (var t = 0; t < 60; t++) { var a = draw(r, p.a, p), b = draw(r, p.b, p); if (!p.carry || hasCarry(a, b)) break; }
      a = sgn(r, p, a); b = sgn(r, p, b);
      if (p.shuffle && r() < 0.5) { var c = a; a = b; b = c; }
      var s = p.dec ? 10 : 1;
      return { q: num(a / s, p) + ' + ' + num(b / s, p, true), v: (a + b) / s, d: p.dec ? 1 : 0 };
    } },
  sub: { label: 'Soustraction', sym: '−', params: { a: [2, 100], b: [2, 100], neg: false, notriv: false, carry: false, dec: false },
    note: 'comme Zetamac : (a + b) − a ; négatifs : parfois a − (a + b)',
    gen: function (r, p) {
      for (var t = 0; t < 60; t++) { var a = draw(r, p.a, p), b = draw(r, p.b, p); if ((!p.carry || hasBorrow(a + b, a)) && !(p.notriv && isTriv(a + b))) break; }
      var s = p.dec ? 10 : 1, d = p.dec ? 1 : 0;
      if (p.neg && r() < 0.5) return { q: num(a / s, p) + ' − ' + num((a + b) / s, p, true), v: -b / s, d: d };
      return { q: num((a + b) / s, p) + ' − ' + num(a / s, p, true), v: b / s, d: d };
    } },
  mul: { label: 'Multiplication', sym: '×', params: { a: [2, 12], b: [2, 100], neg: false, shuffle: false, notriv: false, dec: false },
    note: 'décimaux : a est divisé par 10',
    gen: function (r, p) {
      var a = sgn(r, p, draw(r, p.a, p)), b = sgn(r, p, draw(r, p.b, p)), s = p.dec ? 10 : 1;
      var A = num(a / s, p), B = num(b, p, true);
      if (p.shuffle && r() < 0.5) { A = num(b, p); B = num(a / s, p, true); }
      return { q: A + ' × ' + B, v: a * b / s, d: p.dec ? 1 : 0 };
    } },
  div: { label: 'Division', sym: '÷', params: { a: [2, 12], b: [2, 100], neg: false, notriv: false, dec: false },
    note: 'exacte, comme Zetamac : (a × b) ÷ a ; décimaux : (a × b)/10 ÷ a',
    gen: function (r, p) {
      var a = sgn(r, p, draw(r, p.a, p)), b = sgn(r, p, draw(r, p.b, p)), s = p.dec ? 10 : 1;
      return { q: num(a * b / s, p) + ' ÷ ' + num(a, p, true), v: b / s, d: p.dec ? 1 : 0 };
    } },
  mul3: { label: 'Produit de 3 nombres', sym: '×³', params: { a: [2, 12], b: [2, 12], c: [2, 20], neg: false, shuffle: false, notriv: false },
    gen: function (r, p) {
      var x = [sgn(r, p, draw(r, p.a, p)), sgn(r, p, draw(r, p.b, p)), sgn(r, p, draw(r, p.c, p))];
      if (p.shuffle) for (var i = 2; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = x[i]; x[i] = x[j]; x[j] = t; }
      return { q: num(x[0], p) + ' × ' + num(x[1], p, true) + ' × ' + num(x[2], p, true), v: x[0] * x[1] * x[2] };
    } },
  chain: { label: 'Chaîne', sym: '±', params: { k: [3, 4], a: [2, 99], mul: false, f: [2, 12], notriv: false },
    note: 'k termes dans la plage a ; avec produits : + − × (priorité du ×), facteurs dans la plage f',
    gen: function (r, p) {
      var k = ri(r, p.k), v = draw(r, p.a, p), q = n(v);
      if (!p.mul) {
        for (var i = 1; i < k; i++) { var x = draw(r, p.a, p); if (r() < 0.5) { v += x; q += ' + ' + n(x); } else { v -= x; q += ' − ' + n(x); } }
        return { q: q, v: v };
      }
      var total = 0, term = v;
      for (var j = 1; j < k; j++) {
        var u = r();
        if (u < 1 / 3) { var y = draw(r, p.f, p); term *= y; q += ' × ' + n(y); }
        else { total += term; var z = draw(r, p.a, p); term = u < 2 / 3 ? z : -z; q += (u < 2 / 3 ? ' + ' : ' − ') + n(z); }
      }
      return { q: q, v: total + term };
    } },
  mulx: { label: 'Produit de décimaux', sym: '×,', params: { a: [11, 99], b: [11, 99], rond: false },
    note: 'a et b divisés par 10 ; ronds : 0,25 × 48, 1,5 × 26… (b sert de plage pour l’entier)',
    gen: function (r, p) {
      if (p.rond) {
        var c = pick(r, ROUND_DEC), k = ri(r, [Math.max(1, Math.ceil(p.b[0] / c[1])), Math.max(1, Math.floor(p.b[1] / c[1]))]) * c[1];
        return r() < 0.5 ? { q: fmtNum(c[0], 3).replace(/,?0+$/, '') + ' × ' + n(k), v: c[0] * k, d: 2 } : { q: n(k) + ' × ' + fmtNum(c[0], 3).replace(/,?0+$/, ''), v: c[0] * k, d: 2 };
      }
      var a = ri(r, p.a), b = ri(r, p.b); return { q: fmtNum(a / 10, 1) + ' × ' + fmtNum(b / 10, 1), v: a * b / 100, d: 2 };
    } },
  addx: { label: 'Addition/soustraction de décimaux', sym: '±,', params: { a: [1, 99], d: 2, rond: false },
    note: 'deux nombres de la plage a avec d décimales ; ronds : quarts et demis (,25 ,5 ,75)',
    gen: function (r, p) {
      var f = p.rond ? 4 : Math.pow(10, p.d), dd = p.rond ? 2 : p.d;
      var x = ri(r, [p.a[0] * f, p.a[1] * f]) / f, y = ri(r, [p.a[0] * f, p.a[1] * f]) / f;
      if (r() < 0.5) return { q: fmtNum(x, dd).replace(/,?0+$/, '') + ' + ' + fmtNum(y, dd).replace(/,?0+$/, ''), v: x + y, d: dd };
      var hi = Math.max(x, y), lo = Math.min(x, y);
      return { q: fmtNum(hi, dd).replace(/,?0+$/, '') + ' − ' + fmtNum(lo, dd).replace(/,?0+$/, ''), v: hi - lo, d: dd };
    } },
  sq: { label: 'Carré', sym: 'x²', params: { n: [11, 99] },
    gen: function (r, p) { var x = ri(r, p.n); return { q: n(x) + '²', v: x * x }; } },
  cube: { label: 'Cube', sym: 'x³', params: { n: [2, 20] },
    gen: function (r, p) { var x = ri(r, p.n); return { q: n(x) + '³', v: x * x * x }; } },
  pow: { label: 'Puissance', sym: 'xⁿ', params: { b: [2, 9], e: [2, 10] }, note: 'b puissance e',
    gen: function (r, p) { var b = ri(r, p.b), e = ri(r, p.e); while (e > 1 && Math.pow(b, e) >= 1e12) e--; return { q: n(b) + sup(e), v: Math.pow(b, e) }; } },
  sqrt: { label: 'Racine carrée exacte', sym: '√', params: { n: [2, 99] }, note: 'racine de n²',
    gen: function (r, p) { var x = ri(r, p.n); return { q: '√' + n(x * x), v: x }; } },
  cbrt: { label: 'Racine cubique exacte', sym: '∛', params: { n: [2, 20] }, note: 'racine cubique de n³',
    gen: function (r, p) { var x = ri(r, p.n); return { q: '∛' + n(x * x * x), v: x }; } },
  sqrtx: { label: 'Racine carrée approchée', sym: '√≈', params: { x: [2, 999], d: 1 }, note: 'n non carré parfait',
    gen: function (r, p) {
      var x = ri(r, p.x);
      for (var i = 0; i < 50 && Math.round(Math.sqrt(x)) * Math.round(Math.sqrt(x)) === x; i++) x = ri(r, p.x);
      return { q: '√' + n(x), v: Math.sqrt(x), d: p.d };
    } },
  divx: { label: 'Division approchée', sym: '÷≈', params: { a: [100, 9999], b: [11, 99], d: 2, rond: false, int: false },
    note: 'ronds : diviseur parmi 2, 4, 5, 8, 20, 25, 40, 50 (résultat décimal exact)',
    gen: function (r, p) {
      var a = ri(r, p.a), b = p.rond ? pick(r, [2, 4, 5, 8, 20, 25, 40, 50]) : ri(r, p.b);
      if (p.int) a = ri(r, [Math.max(1, Math.ceil(p.a[0] / b)), Math.max(1, Math.floor(p.a[1] / b))]) * b;
      return { q: n(a) + ' ÷ ' + n(b), v: a / b, d: p.rond ? Math.max(p.d, 3) : p.d };
    } },
  frac: { label: 'Fraction en décimal', sym: 'a/b', params: { b: [2, 19], d: 3, rond: false }, note: 'a/b avec 0 < a < b ; ronds : b parmi 2, 4, 5, 8, 10, 16, 20, 25, 40',
    gen: function (r, p) {
      var b = p.rond ? pick(r, [2, 4, 5, 8, 10, 16, 20, 25, 40]) : Math.max(2, ri(r, p.b)), a = ri(r, [1, b - 1]);
      return { q: n(a) + '/' + n(b), v: a / b, d: p.rond ? 4 : p.d };
    } },
  fracof: { label: 'Fraction d’un nombre', sym: 'a/b de', params: { b: [2, 12], x: [10, 500], d: 1, rond: true }, note: 'a/b de x ; ronds : x multiple de b (résultat entier)',
    gen: function (r, p) {
      var b = Math.max(2, ri(r, p.b)), a = ri(r, [1, b - 1]), x;
      for (var t = 0; t < 20 && gcd(a, b) > 1; t++) a = ri(r, [1, b - 1]);   // fraction irréductible
      if (p.rond) x = ri(r, [Math.max(1, Math.ceil(p.x[0] / b)), Math.max(1, Math.floor(p.x[1] / b))]) * b; else x = ri(r, p.x);
      return { q: n(a) + '/' + n(b) + ' de ' + n(x), v: a * x / b, d: p.d };
    } },
  pct: { label: 'Pourcentage', sym: '%', params: { p: [1, 99], x: [10, 999], d: 1, rond: false, int: false },
    note: 'ronds : 5, 10, 12,5, 15, 20, 25, 37,5, 75 %… de multiples de 8 ou de 10',
    gen: function (r, p) {
      if (p.rond) {
        var c = pick(r, ROUND_PCT), m = c % 1 ? 8 : 10, x = ri(r, [Math.max(1, Math.ceil(p.x[0] / m)), Math.max(1, Math.floor(p.x[1] / m))]) * m;
        return { q: fmtNum(c, 1).replace(/,0$/, '') + ' % de ' + n(x), v: c * x / 100, d: Math.max(p.d, 2) };
      }
      var a = ri(r, p.p), b = ri(r, p.x);
      if (p.int) { var m2 = 100 / gcd(a, 100); b = ri(r, [Math.max(1, Math.ceil(p.x[0] / m2)), Math.max(1, Math.floor(p.x[1] / m2))]) * m2; }
      return { q: n(a) + ' % de ' + n(b), v: a * b / 100, d: p.d };
    } }
};

var PARAM_LABELS = { a: 'a', b: 'b', c: 'c', k: 'termes', n: 'n', e: 'exposant', x: 'x', p: 'pourcentage', d: 'décimales max', f: 'facteurs ×',
  rond: 'valeurs rondes', neg: 'nombres négatifs', shuffle: 'ordre aléatoire', notriv: 'exclure les cas triviaux (0, 1, 10, 100…)',
  carry: 'forcer une retenue', dec: 'opérandes décimaux', int: 'résultat entier', mul: 'avec produits (×)' };
function isTriv(x) { x = Math.abs(x); return x === 0 || x === 1 || x === 10 || x === 100 || x === 1000; }
function draw(r, range, p) { var x = ri(r, range); if (p.notriv) for (var i = 0; i < 40 && isTriv(x); i++) x = ri(r, range); return x; }
function sgn(r, p, x) { return p.neg && r() < 0.5 ? -x : x; }
// Nombre affiché ; négatif entre parenthèses s'il n'est pas en tête ; décimaux sans zéro inutile.
function num(x, p, notFirst) { var t = p.dec && x % 1 ? canon(x, 2) : n(x); return x < 0 && notFirst ? '(' + t + ')' : t; }
function hasCarry(a, b) { a = Math.abs(a); b = Math.abs(b); while (a > 0 || b > 0) { if (a % 10 + b % 10 >= 10) return true; a = Math.floor(a / 10); b = Math.floor(b / 10); } return false; }
function hasBorrow(a, b) { while (b > 0) { if (a % 10 < b % 10) return true; a = Math.floor(a / 10); b = Math.floor(b / 10); } return false; }
var ROUND_PCT = [1, 2, 4, 5, 10, 12.5, 15, 20, 25, 30, 37.5, 40, 50, 60, 62.5, 70, 75, 80, 87.5, 90, 125, 150];
var ROUND_DEC = [[0.5, 2], [0.25, 4], [0.75, 4], [0.2, 5], [0.4, 5], [0.125, 8], [1.5, 2], [2.5, 2], [1.25, 4], [0.05, 20], [0.04, 25]];
function gcd(a, b) { return b ? gcd(b, a % b) : a; }
function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }

// Une question : texte, valeur exacte, décimales, approchée ou non.
function genQuestion(opId, params, rng) {
  var def = OPS[opId], p = {};
  for (var k in def.params) p[k] = (params && params[k] !== undefined) ? params[k] : def.params[k];
  var g = def.gen(rng, p), d = g.d || 0, f = Math.pow(10, d), vf = g.v * f;
  var eps = 1e-9 * Math.max(1, Math.abs(vf));               // erreurs d'arrondi des flottants (0,1 + 0,2…)
  var exact = Math.abs(vf - Math.round(vf)) < eps;
  var rounded = Math.round(vf + (g.v >= 0 ? eps : -eps)) / f;
  var trunc = (g.v >= 0 ? Math.floor(vf + eps) : Math.ceil(vf - eps)) / f;
  var rc = canon(rounded, d), tc = canon(trunc, d), accept = [rc];
  // Troncature acceptée aussi, sauf si elle est le début de l'arrondi (ex. √50 : arrondi 7,1,
  // troncature 7 → « 7 » validerait avant qu'on ait tapé la décimale).
  if (tc !== rc && rc.indexOf(tc) !== 0) accept.push(tc);
  return { op: opId, q: g.q, d: d, approx: !exact, accept: accept, ans: rc };
}

// Écriture attendue : virgule, pas de zéros inutiles (7 et non 7,0 ; 0,5 et non 0,50).
function canon(x, d) {
  var s = Math.abs(x).toFixed(d);
  if (d > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  s = s.replace('.', ',');
  return (x < 0 && s !== '0' ? '−' : '') + s;
}

function isCorrect(question, typed) { return question.accept.indexOf(typed) >= 0; }

function zOps(addR, mulA, mulB) {
  return [{ op: 'add', p: { a: addR, b: addR } }, { op: 'sub', p: { a: addR, b: addR } },
          { op: 'mul', p: { a: mulA, b: mulB } }, { op: 'div', p: { a: mulA, b: mulB } }];
}

// Réglages intégrés, rangés par groupe (ordre du menu).
var GROUPS = ['Zetamac', 'Optiver', 'Opérations', 'Puissances et racines', 'Approximations'];
var BUILTIN = [
  { id: 'zdef', name: 'Zetamac défaut', short: 'Classique', group: 'Zetamac', mode: 'time', duration: 120, ops: zOps([2, 100], [2, 12], [2, 100]) },
  { id: 'zdif', name: 'Zetamac difficile', short: 'Difficile', group: 'Zetamac', mode: 'time', duration: 120, ops: zOps([2, 1000], [2, 20], [2, 200]) },
  { id: 'opt80', name: 'Optiver : 80 questions en 8 min', short: 'Optiver 80/8', group: 'Optiver', mode: 'time', duration: 480, cap: 80,
    ops: [{ op: 'add', p: { a: [10, 999], b: [10, 999] } }, { op: 'sub', p: { a: [10, 999], b: [10, 999] } },
          { op: 'mul', p: { a: [2, 20], b: [10, 99] } }, { op: 'div', p: { a: [2, 20], b: [2, 99] } },
          { op: 'addx', p: { a: [1, 99], d: 2, rond: true } }, { op: 'mulx', p: { a: [11, 99], b: [4, 200], rond: true } },
          { op: 'pct', p: { p: [1, 99], x: [10, 800], d: 2, rond: true } }, { op: 'fracof', p: { b: [2, 12], x: [10, 500], d: 1, rond: true } }] },
  { id: 'optr', name: 'Optiver : décimaux, fractions, pourcentages ronds', short: 'Optiver ronds', group: 'Optiver', mode: 'time', duration: 120,
    ops: [{ op: 'mulx', p: { a: [11, 99], b: [4, 200], rond: true } }, { op: 'pct', p: { p: [1, 99], x: [10, 800], d: 2, rond: true } },
          { op: 'fracof', p: { b: [2, 12], x: [10, 500], d: 1, rond: true } }, { op: 'frac', p: { b: [2, 19], d: 4, rond: true } },
          { op: 'divx', p: { a: [10, 999], b: [11, 99], d: 3, rond: true } }, { op: 'addx', p: { a: [1, 99], d: 2, rond: true } }] },
  { id: 'mul2', name: 'Produits 2 chiffres × 2 chiffres', short: '2 × 2 chiffres', group: 'Opérations', mode: 'time', duration: 120, ops: [{ op: 'mul', p: { a: [11, 99], b: [11, 99] } }] },
  { id: 'add4', name: 'Additions et soustractions à 4 chiffres', short: '± 4 chiffres', group: 'Opérations', mode: 'time', duration: 120, ops: [{ op: 'add', p: { a: [100, 9999], b: [100, 9999] } }, { op: 'sub', p: { a: [100, 9999], b: [100, 9999] } }] },
  { id: 'chain', name: 'Chaînes de 3 à 5 termes', short: 'Chaînes', group: 'Opérations', mode: 'time', duration: 120, ops: [{ op: 'chain', p: { k: [3, 5], a: [2, 99] } }] },
  { id: 'mul3', name: 'Produits de 3 nombres', short: 'a × b × c', group: 'Opérations', mode: 'time', duration: 120, ops: [{ op: 'mul3', p: { a: [2, 12], b: [2, 12], c: [2, 20] } }] },
  { id: 'sq', name: 'Carrés de 11 à 99', short: 'Carrés', group: 'Puissances et racines', mode: 'time', duration: 120, ops: [{ op: 'sq', p: { n: [11, 99] } }] },
  { id: 'cube', name: 'Cubes de 2 à 20', short: 'Cubes', group: 'Puissances et racines', mode: 'time', duration: 120, ops: [{ op: 'cube', p: { n: [2, 20] } }] },
  { id: 'pow', name: 'Puissances', short: 'Puissances', group: 'Puissances et racines', mode: 'time', duration: 120, ops: [{ op: 'pow', p: { b: [2, 9], e: [2, 10] } }] },
  { id: 'roots', name: 'Racines exactes', short: 'Racines', group: 'Puissances et racines', mode: 'time', duration: 120, ops: [{ op: 'sqrt', p: { n: [2, 99] } }, { op: 'cbrt', p: { n: [2, 20] } }] },
  { id: 'sqrtx', name: 'Racines approchées (1 décimale)', short: 'Racines ≈', group: 'Puissances et racines', mode: 'time', duration: 120, ops: [{ op: 'sqrtx', p: { x: [2, 999], d: 1 } }] },
  { id: 'divx', name: 'Divisions approchées (2 décimales)', short: 'Divisions ≈', group: 'Approximations', mode: 'time', duration: 120, ops: [{ op: 'divx', p: { a: [100, 9999], b: [11, 99], d: 2 } }] },
  { id: 'frac', name: 'Fractions en décimal (3 décimales)', short: 'Fractions', group: 'Approximations', mode: 'time', duration: 120, ops: [{ op: 'frac', p: { b: [2, 19], d: 3 } }] },
  { id: 'pct', name: 'Pourcentages', short: 'Pourcentages', group: 'Approximations', mode: 'time', duration: 120, ops: [{ op: 'pct', p: { p: [1, 99], x: [10, 999], d: 1 } }] },
  { id: 'mulx', name: 'Produits de décimaux', short: 'Décimaux', group: 'Approximations', mode: 'time', duration: 120, ops: [{ op: 'mulx', p: { a: [11, 99], b: [11, 99] } }] },
  { id: 'mixx', name: 'Mélange d’approximations', short: 'Mélange ≈', group: 'Approximations', mode: 'time', duration: 180, ops: [{ op: 'divx', p: { a: [100, 9999], b: [11, 99], d: 2 } }, { op: 'frac', p: { b: [2, 19], d: 3 } }, { op: 'pct', p: { p: [1, 99], x: [10, 999], d: 1 } }, { op: 'sqrtx', p: { x: [2, 999], d: 1 } }] }
];

// Générateur d'une partie : même seed + même réglage = mêmes questions.
function makeGenerator(preset, seed) {
  var rng = seedToRng(String(seed)), bags = {};
  return function () {
    var i = Math.floor(rng() * preset.ops.length), o = preset.ops[i];
    if (o.op === 'list') {   // questions fixes [op, texte, réponse, acceptées] : tirage sans remise, ordre mélangé
      if (!bags[i] || !bags[i].length) {
        bags[i] = o.p.items.slice();
        for (var j = bags[i].length - 1; j > 0; j--) { var k = Math.floor(rng() * (j + 1)), t = bags[i][j]; bags[i][j] = bags[i][k]; bags[i][k] = t; }
      }
      var it = bags[i].pop(), dec = it[2].split(',')[1];
      return { op: it[0], q: it[1], d: dec ? dec.length : 0, approx: !!it[3], accept: it[3] || [it[2]], ans: it[2] };
    }
    return genQuestion(o.op, o.p, rng);
  };
}

if (typeof module !== 'undefined') module.exports = { OPS: OPS, BUILTIN: BUILTIN, GROUPS: GROUPS, genQuestion: genQuestion, isCorrect: isCorrect, makeGenerator: makeGenerator, fmtNum: fmtNum, seedToRng: seedToRng, PARAM_LABELS: PARAM_LABELS };
