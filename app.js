'use strict';
/* Interface : jeu, historique, statistiques, réglages, fiches. */

var APP_NAME = 'Zetamieux';
var VERSION = '1.0';

// ---------- Stockage ----------
var DB = {
  db: null,
  open: function () {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('calcul', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('games', { keyPath: 'id' }); };
      r.onsuccess = function () { DB.db = r.result; res(); };
      r.onerror = function () { rej(r.error); };
    });
  },
  tx: function (mode, fn) {
    return new Promise(function (res, rej) {
      var t = DB.db.transaction('games', mode), st = t.objectStore('games'), out = fn(st);
      t.oncomplete = function () { res(out && out.result); };
      t.onerror = function () { rej(t.error); };
    });
  },
  all: function () { return DB.tx('readonly', function (s) { return s.getAll(); }); },
  put: function (g) { return DB.tx('readwrite', function (s) { s.put(g); }); },
  putMany: function (gs) { return DB.tx('readwrite', function (s) { gs.forEach(function (g) { s.put(g); }); }); },
  del: function (id) { return DB.tx('readwrite', function (s) { s.delete(id); }); },
  clear: function () { return DB.tx('readwrite', function (s) { s.clear(); }); }
};
function lsGet(k, d) { try { var v = localStorage.getItem('cm.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { localStorage.setItem('cm.' + k, JSON.stringify(v)); }

// ---------- État ----------
var S = {
  tab: 'play', view: 'play', args: null, stack: [],
  games: [], custom: lsGet('presets', []), sel: lsGet('sel', 'zdef'), profile: lsGet('profile', ''), favs: lsGet('favs', ['zdef', 'zdif']),
  kbd: lsGet('kbd', 'system'),
  goals: lsGet('goals', {}),
  paceBar: lsGet('paceBar', false),   // barre d'objectif pendant la partie (sinon objectif = graphe + fin de partie)     // objectif par réglage, dans l'unité de ses stats (score, q/min ou secondes)   // 'system' : clavier du téléphone ; 'pad' : pavé de l'appli
  seed: '', statsPid: null, range: '30', histPid: 'all', openDays: {}, sheet: null
};
var G = null; // partie en cours

function allPresets() { return BUILTIN.concat(S.custom); }
function presetById(id) {
  var all = allPresets();
  for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
}
function presetName(id, fallback) { var p = presetById(id); return p ? p.name : (fallback || id); }
function presetShort(id, fallback) { var p = presetById(id); return p ? (p.short || p.name) : (fallback || id); }
function ddmm(t) { var d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
// Empreinte des paramètres qui changent les questions ou le score (valeurs par défaut comprises).
function cfgKey(p) {
  var ops = p.ops.map(function (o) {
    if (o.op === 'list') return o;
    var q = {}; Object.keys(OPS[o.op].params).forEach(function (k) { q[k] = o.p && o.p[k] !== undefined ? o.p[k] : OPS[o.op].params[k]; });
    return { op: o.op, p: q };
  });
  return JSON.stringify([p.mode, p.mode === 'count' ? p.count : p.duration, p.mode === 'count' ? 0 : (p.cap || 0), ops]);
}
function isCustom(id) { return S.custom.some(function (p) { return p.id === id; }); }
function isFav(id) { return S.favs.indexOf(id) >= 0; }
function usage() { var u = {}; S.games.forEach(function (g) { u[g.pid] = (u[g.pid] || 0) + 1; }); return u; }

// ---------- Utilitaires ----------
function $(s) { return document.querySelector(s); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(x) { return (x < 10 ? '0' : '') + x; }
function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function hhmm(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function dayLabel(k) {
  var today = dayKey(Date.now()), yest = dayKey(Date.now() - 864e5);
  if (k === today) return 'Aujourd’hui';
  if (k === yest) return 'Hier';
  var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  var j = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getDay()];
  return j + ' ' + (+p[2]) + '/' + p[1] + (p[0] != new Date().getFullYear() ? '/' + p[0] : '');
}
function sec(ms, d) { return (ms / 1000).toFixed(d === undefined ? 1 : d).replace('.', ','); }
function newSeed() { return Math.random().toString(36).slice(2, 8); }
function opsSummary(p) { return p.ops.map(function (o) { return o.op === 'list' ? o.p.items.length + ' questions fixes' : OPS[o.op].sym; }).join(' '); }
function modeLabel(p) { return p.mode === 'count' ? p.count + ' questions' : (p.duration % 60 === 0 && p.duration >= 180 ? p.duration / 60 + ' min' : p.duration + ' s') + (p.cap ? ' · ' + p.cap + ' q max' : ''); }
function capOf(g) { return g.cfg && g.cfg.cap && g.mode !== 'count' ? g.cfg.cap : 0; }
function qpm(g) { return g.score / Math.max(g.el, 1000) * 60000; }
function metric(g) { return g.mode === 'count' ? g.el / 1000 : capOf(g) ? qpm(g) : g.score; }
function isCapPid(pid) {
  for (var i = 0; i < S.games.length; i++) if (S.games[i].pid === pid) return !!capOf(S.games[i]);
  var p = presetById(pid); return !!(p && p.cap && p.mode !== 'count');
}
function mmss(ms) { var s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + pad(s % 60); }
// Score affiché pour une partie : temps (mode nombre), « 80 · 6:42 » (plafond atteint) ou score.
function gameScoreHtml(g) {
  if (g.mode === 'count') return sec(g.el, 0) + '<small> s</small>';
  if (capOf(g) && g.score >= capOf(g)) return g.score + '<small> · ' + mmss(g.el) + '</small>';
  return String(g.score);
}
function lowerBetter(pid) {
  for (var i = 0; i < S.games.length; i++) if (S.games[i].pid === pid) return S.games[i].mode === 'count';
  var p = presetById(pid); return !!(p && p.mode === 'count');
}
function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }
function fmtMetric(pid, v) { return lowerBetter(pid) ? sec(v * 1000) + ' s' : String(Math.round(v * 10) / 10).replace('.', ',') + (isCapPid(pid) ? ' q/min' : ''); }

var IC = {
  book: '<svg viewBox="0 0 24 24"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7h6M9 10h4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M7 9h4M14 9h4M15.5 6.8v4.4M7.2 14.2l2.6 2.6M9.8 14.2l-2.6 2.6M14 14.5h4M14 17h4"/></svg>',
  hist: '<svg viewBox="0 0 24 24"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4.5H8"/><path d="M12 7.5V12l3 2"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M5 20V12M12 20V5M19 20v-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8 20h8M9 17h6"/></svg>',
  flame: '<svg viewBox="0 0 24 24"><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.2 3.6-8.3.5 1.7 1.4 2.8 2.6 3.4.3-2.5 1.4-5 3.3-6.4-.2 3.4 4.5 6.2 4.5 11.1C19.5 18.3 16 21 12 21z"/></svg>'
};

// ---------- Navigation ----------
function go(view, args) {
  S.stack.push({ view: S.view, args: S.args });
  S.view = view; S.args = args || null;
  try { history.pushState({ d: S.stack.length }, ''); } catch (e) { }
  render(); window.scrollTo(0, 0);
}
function back() {
  if (S.stack.length) { try { history.back(); } catch (e) { popView(); } } else { setTab('play'); }
}
function popView() {
  if (S.view === 'game' && G && !G.done && G.started) {
    // Retour Android pendant une partie : on reste, et on demande.
    try { history.pushState({}, ''); } catch (e) { }
    ask('Abandonner la partie ?\nElle ne sera pas enregistrée.', 'Abandonner', quitNow, true);
    return;
  }
  if (S.view === 'game' && G && !G.started) stopGame();
  var prev = S.stack.pop();
  if (prev) { S.view = prev.view; S.args = prev.args; render(); }
}
window.addEventListener('popstate', popView);
function removePreset(id, played) {
  if (played) S.custom.forEach(function (c) { if (c.id === id) c.archived = true; });
  else S.custom = S.custom.filter(function (c) { return c.id !== id; });
  lsSet('presets', S.custom);
  var f = S.favs.indexOf(id); if (f >= 0) { S.favs.splice(f, 1); lsSet('favs', S.favs); }
  if (S.sel === id) { S.sel = 'zdef'; lsSet('sel', 'zdef'); }
  back();
}
function quitNow() {
  stopGame(); G = null;
  var n = S.stack.length; S.stack = []; S.view = 'play'; S.tab = 'play'; render();
  if (n) try { history.go(-n); } catch (e) { }
}
function setTab(t) {
  if (S.stack.length) { var n = S.stack.length; S.stack = []; try { history.go(-n); } catch (e) { } }
  S.tab = t; S.view = t; S.args = null; render(); window.scrollTo(0, 0);
}

// ---------- Rendu ----------
function render() {
  var main = $('#main'), nav = $('#nav');
  var inGame = S.view === 'game';
  document.body.className = inGame ? 'in-game' : '';
  var V = VIEWS[S.view] || VIEWS.play;
  main.innerHTML = V();
  nav.style.display = inGame ? 'none' : '';
  if (!inGame) nav.innerHTML = navHtml();
  if (S.view === 'game') renderQ();
  renderSheet();
}
function navHtml() {
  var tabs = [['book', 'Modules', IC.book], ['play', 'Jouer', IC.play], ['hist', 'Historique', IC.hist], ['stats', 'Stats', IC.stats]];
  return tabs.map(function (t) {
    var on = (t[0] === 'book' ? S.sheet === 'book' : S.tab === t[0] && S.sheet !== 'book');
    return '<button class="tab' + (on ? ' on' : '') + '" data-act="tab" data-arg="' + t[0] + '"><span class="ti">' + t[2] + '</span><span>' + t[1] + '</span></button>';
  }).join('');
}
function header(title, withBack, right) {
  return '<header class="bar">' + (withBack ? '<button class="icon" data-act="back" aria-label="Retour">' + IC.back + '</button>' : '') +
    '<h1>' + esc(title) + '</h1>' + (right || '') + '</header>';
}

var VIEWS = {};

// ----- Accueil (Jouer) -----
VIEWS.play = function () {
  var p = presetById(S.sel) || BUILTIN[0];
  return '<div class="home">' +
    '<div class="home-top"><button class="pill" data-act="menu">' + esc(p.short || p.name) + IC.chev + '</button>' +
    '<button class="icon" data-act="settings" aria-label="Réglages">' + IC.gear + '</button></div>' +
    '<div class="home-center"><div class="logo">' + APP_NAME + '</div>' +
    '<div class="home-sub">' + esc(p.name) + '<br><span>' + modeLabel(p) + ' · ' + esc(opsSummary(p)) + '</span></div>' +
    '<button class="start" data-act="start">Démarrer</button>' +
    (S.games.length >= 20 && (backupAge() === null || backupAge() > 14) ? '<button class="backupwarn" data-act="settings">Sauvegarde conseillée (dernière : ' + backupText() + ')</button>' : '') +
    '<div class="seedrow"><label>Seed <input id="seed" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="aléatoire" value="' + esc(S.seed) + '"></label></div>' +
    '</div></div>';
};

// ----- Menu des catégories (feuille du bas) -----
function menuHtml(mode) {
  var u = usage(), all = allPresets(), cur = mode === 'stats' ? S.statsPid : S.sel;
  function row(p) {
    var r = '<div class="mrow' + (p.id === cur ? ' on' : '') + '"><button class="mmain" data-act="pick" data-arg="' + p.id + '" data-mode="' + mode + '">' +
      '<span class="mname">' + esc(p.name) + '</span><span class="msub">' + modeLabel(p) + ' · ' + esc(opsSummary(p)) + (u[p.id] ? ' · ' + u[p.id] + ' partie' + (u[p.id] > 1 ? 's' : '') : '') + '</span></button>';
    if (mode === 'play' && isCustom(p.id)) r += '<button class="icon small" data-act="edit" data-arg="' + p.id + '" aria-label="Modifier">' + IC.edit + '</button>';
    if (mode === 'play') r += '<button class="icon small star' + (isFav(p.id) ? ' fav' : '') + '" data-act="fav" data-arg="' + p.id + '" aria-label="Favori">' + IC.star + '</button>';
    return r + '</div>';
  }
  function keep(ps) { return mode === 'stats' ? ps.filter(function (p) { return u[p.id]; }) : ps; }
  var h = '<div class="sheet-head"><h2>' + (mode === 'stats' ? 'Statistiques de…' : 'Catégorie') + '</h2><button class="icon" data-act="closesheet">' + IC.close + '</button></div>';
  // Ordre : Favoris, Custom, puis les groupes intégrés.
  var favs = keep(S.favs.map(presetById).filter(function (p) { return p && !p.archived; }));
  if (favs.length) h += '<h3>Favoris</h3>' + favs.map(row).join('');
  var cust = keep(S.custom.filter(function (p) { return mode === 'stats' || !p.archived; }));
  if (cust.length || mode === 'play') h += '<h3>Custom</h3>' + cust.map(row).join('');
  if (mode === 'play') h += '<button class="mnew" data-act="newpreset">+ Nouveau réglage custom</button>';
  GROUPS.forEach(function (g) {
    var ps = keep(BUILTIN.filter(function (p) { return p.group === g; }));
    if (ps.length) h += '<h3>' + esc(g) + '</h3>' + ps.map(row).join('');
  });
  return h;
}

// ----- Modules (petit livre) -----
function bookHtml() {
  var mods = [['Calcul mental', 'calc', true], ['Astuces', 'tips', true], ['Mémoire', 'mem', true], ['Optiver (QCM)', '', false], ['Probas', 'probas', true], ['Code', 'code', true], ['Machine learning', '', false]];
  return '<div class="sheet-head"><h2>Modules</h2><button class="icon" data-act="closesheet">' + IC.close + '</button></div>' +
    mods.map(function (m) {
      return m[2] ? '<button class="mod" data-act="module" data-arg="' + m[1] + '">' + m[0] + '</button>'
        : '<div class="mod off">' + m[0] + '<span>bientôt</span></div>';
    }).join('');
}

function renderSheet() {
  var sh = $('#sheet');
  if (!S.sheet) { sh.className = ''; sh.innerHTML = ''; return; }
  sh.className = 'open' + (S.sheet === 'book' ? ' left' : '');
  sh.innerHTML = '<div class="veil" data-act="closesheet"></div><div class="panel">' +
    (S.sheet === 'book' ? bookHtml() : menuHtml(S.sheet)) + '</div>';
}

// ----- Partie -----
VIEWS.game = function () {
  return '<div class="game' + (S.kbd === 'system' ? ' sys' : '') + (S.paceBar && goalOf(G.preset.id) ? ' withgoal' : '') + '">' +
    '<div class="game-top"><button class="icon" data-act="quit" aria-label="Abandonner">' + IC.close + '</button>' +
    '<span class="gname">' + esc(G.preset.short || G.preset.name) + '</span>' +
    '<span class="gclock" id="clock">' + (G.started ? clockText() : idleClock()) + '</span><span class="gscore" id="gscore"></span>' +
    (S.paceBar && goalOf(G.preset.id) ? '<div class="pacewrap"><div class="pace" id="pace"><i></i><b></b></div><span id="pacelab" class="pacelab">objectif ' + fmtMetric(G.preset.id, goalOf(G.preset.id)) + '</span></div>' : '') + '</div>' +
    (G.started ? '<div class="gq"><div class="question" id="q"></div><div class="hint" id="hint"></div>' +
    (S.kbd === 'system'
      ? '<div class="ansrow"><input id="ansin" class="answer" type="text" inputmode="decimal" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">' +
        '<button class="negbtn" data-act="neg" aria-label="Changer le signe">±</button></div>'
      : '<div class="answer" id="ans"></div>') + '</div>' :
    '<div class="gq"><button class="ready" data-act="go">Prêt ?<small>Touchez pour lancer le chrono</small></button></div>') +
    (S.kbd === 'system' ? '</div>' : '<div class="pad">' +
    ['7', '8', '9', '⌫', '4', '5', '6', '1', '2', '3', '−', '0', ','].map(function (k) {
      var cls = k === '⌫' ? ' del' : (k === '0' ? ' zero' : (k === '−' || k === ',' ? ' sym' : ''));
      return '<button class="key' + cls + '" data-key="' + k + '">' + k + '</button>';
    }).join('') + '</div></div>');
};
function startGame(preset, seed) {
  seed = seed || newSeed();
  var now = Date.now();
  G = { preset: preset, seed: seed, next: makeGenerator(preset, seed), qs: [], score: 0, typed: '', t0: now, qt: now, done: false, started: false, bs: 0 };
  G.cur = G.next();
  go('game');
  showClockIdle();
}
function clockText() {
  var el = Date.now() - G.t0;
  if (G.preset.mode === 'count') return sec(el, 0) + ' s';
  var s = Math.ceil(Math.max(0, G.preset.duration * 1000 - el) / 1000); return Math.floor(s / 60) + ':' + pad(s % 60);
}
function idleClock() { var d = G.preset.duration; return G.preset.mode === 'count' ? '0 s' : Math.floor(d / 60) + ':' + pad(d % 60); }
function showClockIdle() { var c = $('#clock'); if (c) c.textContent = idleClock(); }
function beginGame() {
  if (!G || G.started) return;
  G.started = true; G.t0 = G.qt = Date.now();
  render(); focusAnswer();
  G.timer = setInterval(updateClock, 200);
  updateClock();
}
function focusAnswer() { var i = $('#ansin'); if (i && document.activeElement !== i) i.focus(); }
// Saisie au clavier du téléphone : on normalise (virgule, signe −) puis même logique que le pavé.
function onNativeInput(el) {
  if (!G || G.done || !G.started) { el.value = ''; return; }
  var v = el.value.replace(/\./g, ',').replace(/[-–]/g, '−').replace(/[^0-9,−]/g, '');
  var neg = v.indexOf('−') >= 0; v = v.replace(/−/g, '');
  var c = v.indexOf(','); if (c >= 0) v = v.slice(0, c + 1) + v.slice(c + 1).replace(/,/g, '');
  if (v.charAt(0) === ',') v = '0' + v;
  v = (neg ? '−' : '') + v;
  if (v.length < G.typed.length) G.bs++;
  typedChanged(v);
  el.value = G.typed;
}
function stopGame() { if (G) { clearInterval(G.timer); G.done = true; } }
function updateClock() {
  if (!G || G.done) return;
  var el = Date.now() - G.t0, c = $('#clock');
  if (G.preset.mode === 'count') { if (c) c.textContent = sec(el, 0) + ' s'; updatePace(); return; }
  var left = Math.max(0, G.preset.duration * 1000 - el), s = Math.ceil(left / 1000);
  if (c) { c.textContent = Math.floor(s / 60) + ':' + pad(s % 60); c.className = 'gclock' + (s <= 10 ? ' low' : ''); }
  updatePace();
  if (left <= 0) endGame();
}
function renderQ() {
  if (!G) return;
  var q = $('#q'), a = $('#ans'), h = $('#hint'), sc = $('#gscore');
  if (q) { q.textContent = G.cur.q; q.className = 'question' + (G.cur.q.length > 14 ? ' long' : '') + (G.cur.q.length > 20 ? ' xlong' : ''); }
  if (h) h.textContent = G.cur.d ? 'jusqu’à ' + G.cur.d + ' décimale' + (G.cur.d > 1 ? 's' : '') + (G.cur.approx ? ' (arrondi)' : '') : '';
  if (a) a.innerHTML = G.typed ? esc(G.typed) : '<span class="ph">?</span>';
  var ai = $('#ansin'); if (ai && ai.value !== G.typed) ai.value = G.typed;
  if (sc) sc.textContent = G.preset.mode === 'count' ? G.score + '/' + G.preset.count : G.preset.cap ? G.score + '/' + G.preset.cap : String(G.score);
}
function press(k) {
  if (!G || G.done || !G.started) return;
  if (G.preset.mode !== 'count' && Date.now() - G.t0 >= G.preset.duration * 1000) { endGame(); return; }
  var t = G.typed;
  if (k === '⌫') { if (t) G.bs++; t = t.slice(0, -1); }
  else if (k === '±') t = t.charAt(0) === '−' ? t.slice(1) : '−' + t;
  else if (k === '−') t = t.charAt(0) === '−' ? t.slice(1) : '−' + t;
  else if (k === ',') { if (t.indexOf(',') < 0) t += (t === '' || t === '−') ? '0,' : ','; }
  else if (t.replace(/[−,]/g, '').length < 12) t += k;
  typedChanged(t);
}
function typedChanged(t) {
  G.typed = t;
  if (isCorrect(G.cur, t)) {
    var now = Date.now();
    G.qs.push([G.cur.op, G.cur.q, G.cur.ans, now - G.qt, G.bs, G.cur.accept.length > 1 ? G.cur.accept : 0]);
    G.score++; G.typed = ''; G.bs = 0;
    if ((G.preset.mode === 'count' && G.score >= G.preset.count) || (G.preset.cap && G.score >= G.preset.cap)) { renderQ(); endGame(); return; }
    G.cur = G.next(); G.qt = now;
  }
  renderQ();
}
function endGame() {
  if (!G || G.done) return;
  stopGame();
  var el = Date.now() - G.t0, p = G.preset;
  var g = { id: G.t0 + '-' + Math.random().toString(36).slice(2, 6), t: G.t0, pid: p.id, pname: p.name, seed: G.seed,
    mode: p.mode, dur: p.mode === 'count' ? p.count : p.duration, score: G.score, el: el, qs: G.qs, profile: S.profile,
    cfg: { mode: p.mode, duration: p.duration, count: p.count, cap: p.cap, ops: p.ops }, v: 2 };
  // Question affichée à la fin du temps, sans réponse : gardée à part (hors stats), avec la saisie en cours.
  if (G.cur && !(p.mode === 'count' && G.score >= p.count) && !(p.cap && G.score >= p.cap))
    g.last = [G.cur.op, G.cur.q, G.cur.ans, Math.max(0, Date.now() - G.qt), G.bs, G.typed];
  var prevBest = bestOf(p.id), prevSeed = seedBest(p.id, G.seed), goal = goalOf(p.id), m = metric(g);
  S.games.push(g);
  DB.put(g).catch(function (e) { info('Enregistrement impossible : ' + e); });
  S.view = 'result'; S.args = { id: g.id, record: prevBest !== null && isBetter(p.id, m, prevBest), first: prevBest === null,
    goal: goal, goalHit: goal > 0 && reached(p.id, m, goal), prevSeed: prevSeed, seedRec: prevSeed !== null && isBetter(p.id, m, prevSeed) };
  render();
  var a = S.args;
  if (a.record || a.goalHit || a.seedRec) celebrate(a.record);
}
// ---------- Objectifs, records de seed, effets ----------
function goalOf(pid) { var v = S.goals[pid]; return v > 0 ? v : 0; }
function reached(pid, v, goal) { return lowerBetter(pid) ? v <= goal : v >= goal; }
// Score qu'il faudrait avoir à l'instant el (ms) pour finir pile sur l'objectif.
function paceTarget(p, el) {
  var goal = goalOf(p.id); if (!goal) return null;
  if (p.mode === 'count') return p.count * el / (goal * 1000);
  if (p.cap) return Math.min(p.cap, goal * el / 60000);
  return goal * el / (p.duration * 1000);
}
function updatePace() {
  var bar = $('#pace'); if (!bar || !G || !G.started) return;
  var el = Date.now() - G.t0, t = paceTarget(G.preset, el); if (t === null) return;
  var p = G.preset, full = p.mode === 'count' ? p.count : p.cap ? p.cap : goalOf(p.id);
  var d = G.score - t, lab = $('#pacelab');
  bar.firstChild.style.width = Math.min(100, 100 * G.score / full) + '%';
  bar.lastChild.style.left = Math.min(100, 100 * t / full) + '%';
  bar.className = 'pace ' + (d >= 0 ? 'ahead' : 'behind');
  if (lab) lab.textContent = el < 3000 ? 'objectif ' + fmtMetric(p.id, goalOf(p.id)) : (d >= 0 ? '+' : '−') + String(Math.abs(Math.round(d * 10) / 10)).replace('.', ',') + ' vs objectif';
}
function seedBest(pid, seed, exceptId) {
  var b = null;
  S.games.forEach(function (g) { if (g.pid === pid && g.seed === seed && g.id !== exceptId && !g.imported) { var m = metric(g); if (b === null || isBetter(pid, m, b)) b = m; } });
  return b;
}
// Effet de fête : confettis (sans dépendance), vibration sur Android.
function celebrate(big) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var box = document.createElement('div'); box.className = 'confetti';
  var cols = ['#2f5bd3', '#f26b1d', '#22c55e', '#f5b400', '#8b5cf6'], n = big ? 90 : 45, h = '';
  for (var i = 0; i < n; i++) {
    h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + cols[i % cols.length] + ';animation-delay:' + (Math.random() * 0.5).toFixed(2) + 's;animation-duration:' + (1.6 + Math.random() * 1.4).toFixed(2) + 's;-webkit-transform:rotate(' + Math.round(Math.random() * 360) + 'deg)"></i>';
  }
  box.innerHTML = h; document.body.appendChild(box);
  setTimeout(function () { box.remove(); }, 3600);
  try { if (navigator.vibrate) navigator.vibrate(big ? [60, 50, 60, 50, 140] : [50, 40, 90]); } catch (e) { }
}
function bestOf(pid) {
  var gs = S.games.filter(function (g) { return g.pid === pid; });
  if (!gs.length) return null;
  var lb = lowerBetter(pid), b = metric(gs[0]);
  gs.forEach(function (g) { var m = metric(g); if (lb ? m < b : m > b) b = m; });
  return b;
}
function isBetter(pid, a, b) { return lowerBetter(pid) ? a < b : a > b; }
function gameById(id) { for (var i = 0; i < S.games.length; i++) if (S.games[i].id === id) return S.games[i]; return null; }

// ----- Résultat -----
VIEWS.result = function () {
  var g = gameById(S.args.id);
  var big = g.mode === 'count' ? sec(g.el) + ' s' : capOf(g) && g.score >= capOf(g) ? mmss(g.el) : g.score;
  return header('Résultat', false) +
    '<div class="result"><div class="rscore">' + big + '</div>' +
    '<div class="rsub">' + (capOf(g) ? (g.score >= capOf(g) ? g.score + ' questions en ' + mmss(g.el) : g.score + ' / ' + capOf(g) + ' questions') + ' · ' + fmtMetric(g.pid, qpm(g)) + '<br>' : '') +
      esc(g.pname) + (S.args.record ? ' · <b class="rec">record</b>' : '') + '</div>' +
    '<div class="rseed">seed ' + esc(g.seed) + ' · ' + corrText(g.qs) + '</div>' +
    resultGoals(g) +
    opBars(g.qs, true) +
    '<div class="btncol"><button class="start" data-act="again">Rejouer</button>' +
    '<button class="ghost" data-act="sameseed" data-arg="' + esc(g.seed) + '">Rejouer la même seed</button>' +
    '<button class="ghost" data-act="game" data-arg="' + g.id + '">Détail de la partie</button>' +
    '<button class="ghost" data-act="tab" data-arg="play">Accueil</button></div></div>';
};

function resultGoals(g) {
  var a = S.args, m = metric(g), h = '';
  if (a.goal) {
    var lb = lowerBetter(g.pid), r = lb ? a.goal / m : m / a.goal;
    h += '<div class="gbox' + (a.goalHit ? ' hit' : '') + '"><div class="gline"><span>' + (a.goalHit ? 'Objectif atteint' : 'Objectif') + '</span><b>' +
      fmtMetric(g.pid, m) + ' / ' + fmtMetric(g.pid, a.goal) + '</b></div>' +
      '<div class="gbar"><i style="width:' + Math.min(100, Math.round(100 * r)) + '%"></i></div>' +
      (a.goalHit ? '' : '<div class="gmiss">Encore ' + fmtMetric(g.pid, Math.abs(a.goal - m)) + (lb ? ' de trop' : '') + '</div>') + '</div>';
  }
  if (a.prevSeed !== null && a.prevSeed !== undefined)
    h += '<div class="gbox' + (a.seedRec ? ' hit' : '') + '"><div class="gline"><span>' + (a.seedRec ? 'Record battu sur cette seed' : 'Record sur cette seed') + '</span><b>' +
      fmtMetric(g.pid, a.prevSeed) + '</b></div></div>';
  return h;
}

// Barres de temps moyen par opération (qs = liste de [op, q, ans, ms]).
function opStats(qs) {
  var by = {};
  qs.forEach(function (x) { (by[x[0]] = by[x[0]] || []).push(x[3]); });
  return Object.keys(by).map(function (op) { return { op: op, n: by[op].length, avg: mean(by[op]) }; })
    .sort(function (a, b) { return Object.keys(OPS).indexOf(a.op) - Object.keys(OPS).indexOf(b.op); });
}
function corrCount(qs) { var n = 0; qs.forEach(function (x) { n += x[4] || 0; }); return n; }
function corrText(qs) { var n = corrCount(qs); return n ? n + ' correction' + (n > 1 ? 's' : '') + ' (⌫)' : 'aucune correction'; }
function opBars(qs, compact, pid) {
  var st = opStats(qs);
  if (!st.length) return '';
  var max = Math.max(5000, Math.max.apply(null, st.map(function (s) { return s.avg; })));
  return '<div class="card"><h3>Temps moyen par question</h3>' + st.map(function (s) {
    var tag = pid ? 'button class="obar" data-act="op" data-arg="' + s.op + '"' : 'div class="obar"';
    return '<' + tag + '><span class="osym">' + esc(OPS[s.op].sym) + '</span><span class="otrack"><span class="ofill" style="width:' +
      Math.max(3, 100 * s.avg / max).toFixed(1) + '%"></span></span><span class="oval">' + sec(s.avg) + ' s</span>' +
      (compact ? '' : '<span class="ocount">' + s.n + '</span>') + '</' + (pid ? 'button' : 'div') + '>';
  }).join('') + (pid ? '<p class="note">Touchez une opération pour sa progression.</p>' : '') + '</div>';
}

// ----- Détail d'une partie -----
VIEWS.gamedetail = function () {
  var g = gameById(S.args.id);
  if (!g) return header('Partie', true) + '<p class="empty">Partie introuvable.</p>';
  var med = median(g.qs.map(function (x) { return x[3]; }));
  var d = new Date(g.t);
  return header('Partie', true) +
    '<div class="card"><div class="kv"><span>Date</span><b>' + dayLabel(dayKey(g.t)) + ' ' + hhmm(g.t) + '</b></div>' +
    '<div class="kv"><span>Catégorie</span><b>' + esc(presetName(g.pid, g.pname)) + '</b></div>' +
    '<div class="kv"><span>' + (g.mode === 'count' ? 'Temps' : 'Score') + '</span><b>' + (g.mode === 'count' ? sec(g.el) + ' s' : g.score) + '</b></div>' +
    '<div class="kv"><span>Seed</span><b>' + esc(g.seed) + '</b></div>' +
    (g.profile ? '<div class="kv"><span>Profil</span><b>' + esc(g.profile) + '</b></div>' : '') +
    (g.imported ? '<p class="note">Partie importée depuis un ancien fichier : seul le score est connu.</p><div class="btnrow">' :
    '<div class="btnrow"><button class="ghost" data-act="sameseed" data-arg="' + esc(g.seed) + '" data-pid="' + g.pid + '">Rejouer cette seed</button>') +
    '<button class="ghost danger" data-act="delgame" data-arg="' + g.id + '">Supprimer</button></div></div>' +
    opBars(g.qs, false) + (g.imported ? '' :
    '<div class="card"><h3>Questions (' + g.qs.length + ')</h3><table class="qt">' + g.qs.map(function (x, i) {
      var slow = x[3] > 2 * med && x[3] > 3000;
      return '<tr' + (slow ? ' class="slow"' : '') + '><td class="qi">' + (i + 1) + '</td><td>' + esc(x[1]) + ' = <b>' + esc(x[2]) + '</b>' +
        (x[4] ? ' <span class="bs">⌫' + (x[4] > 1 ? x[4] : '') + '</span>' : '') + '</td><td class="qs">' + sec(x[3]) + ' s</td></tr>';
    }).join('') + (g.last ? '<tr class="unans"><td class="qi">' + (g.qs.length + 1) + '</td><td>' + esc(g.last[1]) + ' = <b>' + esc(g.last[2]) + '</b>' +
      '<span class="unlab">non répondue' + (g.last[5] ? ' · saisi : ' + esc(g.last[5]) : '') + '</span></td><td class="qs">' + sec(g.last[3]) + ' s</td></tr>' : '') +
      '</table>' + (g.qs.length ? '<p class="note">En orange : plus de deux fois le temps médian (' + sec(med) + ' s).</p>' : '') + '</div>');
};

// ----- Historique -----
VIEWS.hist = function () {
  var u = usage(), pids = Object.keys(u).sort(function (a, b) { return u[b] - u[a]; });
  var gs = S.games.filter(function (g) { return S.histPid === 'all' || g.pid === S.histPid; }).sort(function (a, b) { return b.t - a.t; });
  var h = header('Historique', false);
  if (!S.games.length) return h + '<p class="empty">Aucune partie pour l’instant.</p>';
  h += '<div class="chips"><button class="chip' + (S.histPid === 'all' ? ' on' : '') + '" data-act="histpid" data-arg="all">Toutes</button>' +
    pids.map(function (pid) { return '<button class="chip' + (S.histPid === pid ? ' on' : '') + '" data-act="histpid" data-arg="' + pid + '">' + esc(presetShort(pid)) + '</button>'; }).join('') + '</div>';
  var days = [], byDay = {};
  gs.forEach(function (g) { var k = dayKey(g.t); if (!byDay[k]) { byDay[k] = []; days.push(k); } byDay[k].push(g); });
  days.forEach(function (k, i) {
    var list = byDay[k], open = S.openDays[k] !== undefined ? S.openDays[k] : i < 1;
    var bestTxt = summaryBest(list);
    h += '<button class="dayhead' + (open ? ' open' : '') + '" data-act="day" data-arg="' + k + '"><span><b>' + dayLabel(k) + '</b><small>' +
      list.length + ' partie' + (list.length > 1 ? 's' : '') + bestTxt + '</small></span>' + IC.chev + '</button>';
    if (open) h += list.map(function (g) {
      return '<div class="swipe"><button class="swdel" data-act="swdel" data-arg="' + g.id + '">Supprimer</button>' +
        '<button class="grow" data-act="game" data-arg="' + g.id + '"><span class="gt">' + (g.imported ? 'import' : hhmm(g.t)) + '</span><span class="tag">' +
        esc(presetShort(g.pid, g.pname)) + '</span><span class="gs">' + gameScoreHtml(g) + '</span></button></div>';
    }).join('');
  });
  return h;
};
function summaryBest(list) {
  var pids = {}; list.forEach(function (g) { pids[g.pid] = 1; });
  var k = Object.keys(pids);
  if (k.length !== 1) return '';
  var lb = lowerBetter(k[0]), b = metric(list[0]);
  list.forEach(function (g) { var m = metric(g); if (lb ? m < b : m > b) b = m; });
  return ' · Meilleur : ' + fmtMetric(k[0], b);
}

// ----- Statistiques -----
function statsPidDefault() {
  if (S.statsPid && S.games.some(function (g) { return g.pid === S.statsPid; })) return S.statsPid;
  var u = usage(), best = null;
  Object.keys(u).forEach(function (p) { if (!best || u[p] > u[best]) best = p; });
  return best;
}
function streak() {
  var days = {}; S.games.forEach(function (g) { days[dayKey(g.t)] = 1; });
  var n = 0, t = Date.now();
  if (!days[dayKey(t)]) t -= 864e5;
  while (days[dayKey(t)]) { n++; t -= 864e5; }
  return n;
}
function dailySeries(games, valueFn, range) {
  var byDay = {}, keys = [];
  games.forEach(function (g) { var k = dayKey(g.t), v = valueFn(g); if (v === null) return; if (!byDay[k]) { byDay[k] = []; keys.push(k); } byDay[k].push(v); });
  keys.sort();
  if (range !== 'all') { var lim = dayKey(Date.now() - (+range - 1) * 864e5); keys = keys.filter(function (k) { return k >= lim; }); }
  return keys.map(function (k) { return { key: k, y: mean(byDay[k]), n: byDay[k].length }; });
}
VIEWS.stats = function () {
  var pid = statsPidDefault();
  var h = header('Statistiques', false);
  if (!pid) return h + '<p class="empty">Jouez une partie pour voir vos statistiques.</p>';
  S.statsPid = pid;
  var gs = S.games.filter(function (g) { return g.pid === pid; }).sort(function (a, b) { return a.t - b.t; });
  var lb = lowerBetter(pid), qs = [];
  gs.forEach(function (g) { qs = qs.concat(g.qs); });
  var med = median(qs.map(function (x) { return x[3]; }));
  var withBs = qs.filter(function (x) { return x.length > 4; }), nBs = withBs.filter(function (x) { return x[4] > 0; }).length;
  var solved = gs.reduce(function (s, g) { return s + (g.imported ? g.score : g.qs.length); }, 0);
  var nImp = gs.filter(function (g) { return g.imported; }).length;
  h += '<button class="pill view" data-act="statsmenu">Vue · ' + esc(presetShort(pid)) + IC.chev + '</button>' +
    '<div class="cards2"><div class="bigcard blue">' + IC.trophy + '<b>' + fmtMetric(pid, bestOf(pid)) + '</b><span>' + (lb ? 'Meilleur temps' : isCapPid(pid) ? 'Meilleur rythme' : 'Meilleur score') + '</span></div>' +
    '<div class="bigcard orange">' + IC.flame + '<b>' + streak() + '</b><span>Jours d’affilée</span></div></div>' +
    '<div class="cards3"><div class="smallcard"><b>' + gs.length + '</b><span>Parties</span></div>' +
    '<div class="smallcard"><b>' + solved + '</b><span>Résolues</span></div>' +
    '<div class="smallcard"><b>' + (qs.length ? sec(med) + ' s' : '—') + '</b><span>Temps médian</span></div></div>' +
    opBars(qs, false, pid) + (withBs.length ? '<p class="note" style="margin:-8px 4px 16px">Corrections (⌫) : ' + Math.round(100 * nBs / withBs.length) + ' % des questions en ont au moins une.</p>' : '') + (nImp ? '<p class="note" style="margin:-8px 4px 16px">' + nImp + ' partie' + (nImp > 1 ? 's importées' : ' importée') + ' : comptée' + (nImp > 1 ? 's' : '') + ' dans les scores, pas dans les temps par opération.</p>' : '') +
    '<div class="card"><div class="chead"><h3>' + (lb ? 'Temps moyen par jour' : isCapPid(pid) ? 'Questions par minute (moyenne par jour)' : 'Score moyen par jour') + '</h3>' + trendHtml(gs, metric, lb) + '</div>' +
    rangeChips() + chart(dailySeries(gs, metric, S.range), { lb: lb, unit: lb ? ' s' : '', goal: goalOf(pid) }) + goalDays(gs, pid) + '</div>' +
    '<div class="card"><h3>Dernières parties</h3>' + gs.slice(-5).reverse().map(function (g) {
      return '<button class="grow flat" data-act="game" data-arg="' + g.id + '"><span class="gt">' + dayLabel(dayKey(g.t)) + (g.imported ? '' : ' ' + hhmm(g.t)) + '</span><span class="gs">' + fmtMetric(pid, metric(g)) + '</span></button>';
    }).join('') + '<button class="link" data-act="histof" data-arg="' + pid + '">Tout l’historique de cette catégorie</button></div>' +
    (qs.length >= 30 ? '<div class="card"><h3>Entraînement ciblé</h3><p class="note">Crée un réglage custom avec vos 30 questions les plus lentes de cette catégorie (lenteur mesurée par rapport au temps médian de chaque opération). Il reste fixe ensuite.</p>' +
      '<button class="ghost" data-act="slowpreset" data-arg="' + pid + '">Créer « mes questions lentes »</button></div>' : '');
  return h;
};
function rangeChips() {
  return '<div class="chips">' + [['7', '7 jours'], ['30', '30 jours'], ['all', 'Tout']].map(function (r) {
    return '<button class="chip' + (S.range === r[0] ? ' on' : '') + '" data-act="range" data-arg="' + r[0] + '">' + r[1] + '</button>';
  }).join('') + '</div>';
}
// Tendance : médiane des 7 derniers jours contre médiane des 7 jours d'avant (par partie).
function trendHtml(games, valueFn, lb) {
  var now = Date.now(), lim1 = dayKey(now - 6 * 864e5), lim2 = dayKey(now - 13 * 864e5), a = [], b = [];
  games.forEach(function (g) {
    var k = dayKey(g.t), v = valueFn(g); if (v === null) return;
    if (k >= lim1) a.push(v); else if (k >= lim2) b.push(v);
  });
  if (!a.length || !b.length) return '';
  var d = median(a) - median(b), good = lb ? d < 0 : d > 0;
  if (Math.abs(d) < 0.05) return '<span class="delta flat">= vs 7 j préc.</span>';
  return '<span class="delta ' + (good ? 'up' : 'down') + '" title="médiane des 7 derniers jours vs les 7 précédents">' + (d > 0 ? '↑ +' : '↓ −') +
    (Math.round(Math.abs(d) * 10) / 10).toString().replace('.', ',') + (lb ? ' s' : '') + '<small> vs 7 j préc.</small></span>';
}

// Détail d'une opération dans une catégorie.
VIEWS.op = function () {
  var pid = S.statsPid, op = S.args.op;
  var gs = S.games.filter(function (g) { return g.pid === pid; }).sort(function (a, b) { return a.t - b.t; });
  var all = [];
  gs.forEach(function (g) { g.qs.forEach(function (x) { if (x[0] === op) all.push({ q: x[1], a: x[2], ms: x[3], t: g.t }); }); });
  function opTime(g) {
    var t = g.qs.filter(function (x) { return x[0] === op; }).map(function (x) { return x[3] / 1000; });
    return t.length ? median(t) : null;
  }
  var series = dailySeries(gs, opTime, S.range);
  var slow = all.slice().sort(function (a, b) { return b.ms - a.ms; }).slice(0, 10);
  return header(OPS[op].label, true) +
    '<p class="sub">' + esc(presetName(pid)) + '</p>' +
    '<div class="cards3"><div class="smallcard"><b>' + all.length + '</b><span>Questions</span></div>' +
    '<div class="smallcard"><b>' + sec(mean(all.map(function (x) { return x.ms; }))) + ' s</b><span>Moyenne</span></div>' +
    '<div class="smallcard"><b>' + sec(median(all.map(function (x) { return x.ms; }))) + ' s</b><span>Médiane</span></div></div>' +
    '<div class="card"><div class="chead"><h3>Temps médian par jour</h3>' + trendHtml(gs, opTime, true) + '</div>' + rangeChips() +
    chart(series, { lb: true, unit: ' s', dec: 1 }) + '</div>' +
    '<div class="card"><h3>Les 10 plus lentes</h3><table class="qt">' + slow.map(function (x) {
      return '<tr><td>' + esc(x.q) + ' = <b>' + esc(x.a) + '</b></td><td class="qs">' + sec(x.ms) + ' s</td></tr>';
    }).join('') + '</table></div>';
};

// Graphique en aire (style des captures) : points = moyennes par jour.
function chart(pts, o) {
  if (!pts.length) return '<p class="note">Aucune partie sur cette période.</p>';
  var W = 340, H = 210, L = 30, R = 10, T = 12, B = 24, w = W - L - R, hgt = H - T - B;
  var max = Math.max.apply(null, pts.map(function (p) { return p.y; }).concat(o.goal ? [o.goal * 1.05] : []));
  var step = niceStep(max / 5), hi = Math.max(step, Math.ceil(max / step) * step);
  function X(i) { return pts.length === 1 ? L + w / 2 : L + i * w / (pts.length - 1); }
  function Y(v) { return T + hgt - v / hi * hgt; }
  var data = pts.map(function (p, i) {
    var lab = p.key.split('-'); return [+X(i).toFixed(1), +Y(p.y).toFixed(1), p.key, lab[2] + '/' + lab[1] + ' · ' + String(Math.round(p.y * 10) / 10).replace('.', ',') + (o.unit || '') + (p.n ? ' · ' + p.n + ' partie' + (p.n > 1 ? 's' : '') : '')];
  });
  var s = '<svg class="chart" data-top="' + T + '" data-bot="' + (T + hgt) + '" data-pts="' + esc(JSON.stringify(data)) + '" viewBox="0 0 ' + W + ' ' + H + '"><defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g1"/><stop offset="1" class="g2"/></linearGradient></defs>';
  for (var v = 0; v <= hi + 1e-9; v += step) {
    s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="ax" x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (Math.round(v * 10) / 10).toString().replace('.', ',') + '</text>';
  }
  var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1); }).join(' ');
  if (pts.length > 1) s += '<path class="area" d="' + line + ' L' + X(pts.length - 1).toFixed(1) + ' ' + Y(0) + ' L' + X(0).toFixed(1) + ' ' + Y(0) + ' Z"/>';
  if (o.goal) s += '<line class="goal" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(o.goal).toFixed(1) + '" y2="' + Y(o.goal).toFixed(1) + '"/>' +
    '<text class="goallab" x="' + (L + 4) + '" y="' + (Y(o.goal) + 14).toFixed(1) + '">objectif ' + String(o.goal).replace('.', ',') + '</text>';
  s += '<path class="line" d="' + line + '"/>';
  pts.forEach(function (p, i) {
    s += '<circle class="dot" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + (pts.length > 40 ? 2.5 : 4) + '"/>';
  });
  s += '<line class="cross" x1="0" x2="0" y1="' + T + '" y2="' + (T + hgt) + '" style="display:none"/><circle class="sel" r="6" style="display:none"/>' +
    '<g class="tip" style="display:none"><rect rx="7" ry="7" height="22"/><text y="15"></text></g>';
  var f = pts[0].key.split('-'), l = pts[pts.length - 1].key.split('-');
  s += '<text class="ax" x="' + L + '" y="' + (H - 6) + '">' + f[2] + '/' + f[1] + '</text>';
  if (pts.length > 1) s += '<text class="ax" x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + l[2] + '/' + l[1] + '</text>';
  return s + '</svg><div class="chartfoot"><span class="note">Glissez le doigt sur la courbe pour lire chaque jour.</span></div>';
}
// Jours où la moyenne du jour atteint l'objectif, sur la période affichée.
function goalDays(gs, pid) {
  var goal = goalOf(pid); if (!goal) return '';
  var pts = dailySeries(gs, metric, S.range); if (!pts.length) return '';
  var ok = pts.filter(function (p) { return reached(pid, p.y, goal); }).length, best = gs.filter(function (g) { return reached(pid, metric(g), goal); }).length;
  return '<p class="note">Objectif atteint en moyenne ' + ok + ' jour' + (ok > 1 ? 's' : '') + ' sur ' + pts.length + ' · ' + best + ' partie' + (best > 1 ? 's' : '') + ' au-dessus au total.</p>';
}
function niceStep(x) {
  if (x <= 0) return 1;
  var e = Math.pow(10, Math.floor(Math.log(x) / Math.LN10)), f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}

function goalsHtml() {
  var u = usage(), ids = [];
  S.favs.concat(Object.keys(u), Object.keys(S.goals)).forEach(function (id) { if (ids.indexOf(id) < 0 && presetById(id) && !presetById(id).archived) ids.push(id); });
  return '<div class="card"><h3>Objectifs</h3><p class="note">Ligne rouge sur le graphe et bilan en fin de partie (confettis quand il est atteint). Laissez vide pour aucun objectif.</p>' +
    '<label class="epchk goalchk"><input type="checkbox" id="pacebar"' + (S.paceBar ? ' checked' : '') + '> Barre d’objectif pendant les parties</label>' +
    ids.map(function (id) {
      var unit = lowerBetter(id) ? 's (temps max)' : isCapPid(id) ? 'q/min' : 'points';
      return '<div class="goalrow"><span>' + esc(presetShort(id)) + '</span><input class="field goalin" type="text" inputmode="decimal" data-pid="' + id + '" value="' + (goalOf(id) ? String(goalOf(id)).replace('.', ',') : '') + '" placeholder="—"><small>' + unit + '</small></div>';
    }).join('') + '</div>';
}

// ----- Réglages généraux -----
VIEWS.settings = function () {
  return header('Réglages', true) +
    '<div class="card"><h3>Clavier pendant les parties</h3><div class="seg">' +
      '<button class="chip' + (S.kbd === 'system' ? ' on' : '') + '" data-act="kbd" data-arg="system">Clavier du téléphone</button>' +
      '<button class="chip' + (S.kbd === 'pad' ? ' on' : '') + '" data-act="kbd" data-arg="pad">Pavé de l’appli</button></div>' +
      '<p class="note">Le bouton ± à côté de la réponse donne le signe moins (absent du clavier numérique de l’iPhone).</p></div>' +
    goalsHtml() +
    '<div class="card"><h3>Profil</h3><p class="note">Nom inscrit dans les exports, pour distinguer vos données de celles de votre partenaire.</p>' +
    '<input id="profile" class="field" type="text" placeholder="ex. Ethan" value="' + esc(S.profile) + '"></div>' +
    '<div class="card"><h3>Exporter</h3>' +
    '<button class="ghost" data-act="csvgames">Parties (CSV)</button>' +
    '<button class="ghost" data-act="csvqs">Questions détaillées (CSV)</button>' +
    '<button class="ghost" data-act="backup">Sauvegarde complète (JSON)</button>' +
    '<p class="note"><b>Dernière sauvegarde : ' + backupText() + '.</b> La sauvegarde JSON contient tout (parties et réglages custom) ; elle sert aussi à changer de téléphone.</p></div>' +
    '<div class="card"><h3>Importer</h3><label class="ghost filebtn">Restaurer une sauvegarde (JSON)<input id="restore" type="file" accept=".json,application/json"></label>' +
    '<p class="note">Anciens scores : fichier CSV à deux colonnes <b>date,score</b> (date AAAA-MM-JJ), rangés dans la catégorie choisie.</p>' +
    '<select id="imp-pid" class="field">' + BUILTIN.concat(S.custom).map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '</select>' +
    '<label class="ghost filebtn">Importer des scores (CSV date,score)<input id="impcsv" type="file" accept=".csv,text/csv,text/plain"></label>' +
    '<p class="note">Les parties déjà présentes ne sont pas dupliquées.</p></div>' +
    importsHtml() +
    '<div class="card"><h3>Données</h3><p class="note">' + S.games.length + ' parties enregistrées sur cet appareil.</p>' +
    '<button class="ghost danger" data-act="wipe">Effacer tout l’historique</button></div>' +
    '<p class="note center">' + APP_NAME + ' ' + VERSION + '</p>';
};

// ----- Éditeur de réglage custom -----
VIEWS.edit = function () {
  var p = S.args.p, builtin = S.args.builtin;
  var h = header(builtin ? 'Copie d’un réglage' : (S.args.isNew ? 'Nouveau réglage' : 'Modifier'), true);
  if (builtin) h += '<p class="sub">Les réglages intégrés ne se modifient pas : vous éditez une copie, rangée dans « Custom ».</p>';
  h += '<div class="card"><label class="lbl">Nom<input id="e-name" class="field" type="text" value="' + esc(p.name) + '"></label>' +
    '<label class="lbl">Nom court (pastille)<input id="e-short" class="field" type="text" value="' + esc(p.short || '') + '"></label>' +
    '<div class="lbl">Fin de partie<div class="seg"><button class="chip' + (p.mode !== 'count' ? ' on' : '') + '" data-act="emode" data-arg="time">Durée</button>' +
    '<button class="chip' + (p.mode === 'count' ? ' on' : '') + '" data-act="emode" data-arg="count">Nombre de questions</button></div></div>' +
    (p.mode === 'count' ? '<label class="lbl">Nombre de questions<input id="e-count" class="field" type="number" inputmode="numeric" value="' + (p.count || 20) + '"></label>'
      : '<label class="lbl">Durée (secondes)<input id="e-dur" class="field" type="number" inputmode="numeric" value="' + (p.duration || 120) + '"></label>' +
        '<label class="lbl">Maximum de questions (vide = aucun ; ex. 80 en 480 s)<input id="e-cap" class="field" type="number" inputmode="numeric" value="' + (p.cap || '') + '"></label>') + '</div>';
  h += '<div class="card"><h3>Opérations</h3><p class="note">Cochez celles à inclure ; chaque question en tire une au hasard.</p>';
  var fixed = null; p.ops.forEach(function (o) { if (o.op === 'list') fixed = o; });
  if (fixed) h += '<p class="note">Ce réglage contient ' + fixed.p.items.length + ' questions fixes tirées de votre historique ; elles sont conservées.</p>';
  Object.keys(OPS).forEach(function (id) {
    var def = OPS[id], cur = null;
    p.ops.forEach(function (o) { if (o.op === id) cur = o; });
    h += '<div class="eop' + (cur ? ' on' : '') + '"><label class="echk"><input type="checkbox" data-op="' + id + '"' + (cur ? ' checked' : '') + '> ' + esc(def.label) + ' <span class="osym">' + esc(def.sym) + '</span></label>';
    if (def.note) h += '<div class="note">' + esc(def.note) + '</div>';
    h += '<div class="eparams">';
    Object.keys(def.params).forEach(function (k) {
      var v = cur && cur.p && cur.p[k] !== undefined ? cur.p[k] : def.params[k];
      if (typeof v === 'boolean') h += '<label class="ep epchk"><input type="checkbox" data-op="' + id + '" data-k="' + k + '"' + (v ? ' checked' : '') + '> ' + PARAM_LABELS[k] + '</label>';
      else if (Array.isArray(v)) h += '<span class="ep">' + PARAM_LABELS[k] + ' de <input type="number" inputmode="numeric" data-op="' + id + '" data-k="' + k + '" data-i="0" value="' + v[0] + '"> à <input type="number" inputmode="numeric" data-op="' + id + '" data-k="' + k + '" data-i="1" value="' + v[1] + '"></span>';
      else h += '<span class="ep">' + PARAM_LABELS[k] + ' <input type="number" inputmode="numeric" data-op="' + id + '" data-k="' + k + '" value="' + v + '"></span>';
    });
    h += '</div></div>';
  });
  h += '</div><div class="card"><div class="chead"><h3>Aperçu</h3><button class="link" data-act="epreview">Autres exemples</button></div><div id="preview">' + previewHtml(p) + '</div></div>' +
    '<div class="btncol"><button class="start" data-act="esave">Enregistrer</button>' +
    (!builtin && !S.args.isNew ? '<button class="ghost danger" data-act="edel">Retirer ce réglage du menu</button>' : '') + '</div>';
  return h;
};
// Trois questions d'exemple produites par le réglage en cours d'édition.
function previewHtml(p) {
  if (!p.ops.length) return '<p class="note">Cochez au moins une opération.</p>';
  try {
    var next = makeGenerator(p, newSeed()), out = [];
    for (var i = 0; i < 3; i++) { var q = next(); out.push('<tr><td>' + esc(q.q) + ' = <b>' + esc(q.ans) + '</b></td><td class="qs">' + esc(OPS[q.op] ? OPS[q.op].sym : '') + '</td></tr>'); }
    return '<table class="qt">' + out.join('') + '</table>';
  } catch (e) { return '<p class="note">Réglage invalide : ' + esc(e.message) + '</p>'; }
}
function refreshPreview() { var el = $('#preview'); if (!el || S.view !== 'edit') return; readEditor(); el.innerHTML = previewHtml(S.args.p); }
function readEditor() {
  var p = S.args.p;
  p.name = ($('#e-name').value || 'Sans nom').trim();
  p.short = ($('#e-short').value || '').trim() || p.name;
  if ($('#e-dur')) p.duration = Math.max(10, parseInt($('#e-dur').value, 10) || 120);
  if ($('#e-count')) p.count = Math.max(1, parseInt($('#e-count').value, 10) || 20);
  if ($('#e-cap')) { var cap = parseInt($('#e-cap').value, 10); if (cap > 0) p.cap = cap; else delete p.cap; }
  var ops = [];
  Array.prototype.forEach.call(document.querySelectorAll('.echk input'), function (c) {
    if (!c.checked) return;
    var id = c.getAttribute('data-op'), pr = {};
    Object.keys(OPS[id].params).forEach(function (k) { var dv = OPS[id].params[k]; pr[k] = Array.isArray(dv) ? [0, 0] : typeof dv === 'boolean' ? dv : 0; });
    Array.prototype.forEach.call(document.querySelectorAll('.eparams input[data-op="' + id + '"]'), function (inp) {
      var k = inp.getAttribute('data-k'), i = inp.getAttribute('data-i'), v = parseInt(inp.value, 10);
      if (inp.type === 'checkbox') { pr[k] = inp.checked; return; }
      if (isNaN(v)) v = i === null ? OPS[id].params[k] : OPS[id].params[k][+i];
      if (i === null) pr[k] = Math.max(0, Math.min(6, v)); else pr[k][+i] = Math.max(1, v);
    });
    ops.push({ op: id, p: pr });
  });
  S.args.p.ops.forEach(function (o) { if (o.op === 'list') ops.push(o); });
  p.ops = ops;
}

// ----- Fiches (Astuces, Mémoire) -----
VIEWS.tips = function () {
  return header('Astuces', true) + '<p class="sub">Fiches à revoir. Le contenu est à compléter ensemble.</p>' +
    FICHES.map(function (f, i) { return '<button class="grow flat" data-act="fiche" data-arg="' + i + '"><span>' + esc(f.t) + '</span></button>'; }).join('');
};
VIEWS.fiche = function () { var f = FICHES[S.args.i]; return header(f.t, true) + '<div class="card fiche">' + f.html() + '</div>'; };
VIEWS.mem = function () { return header('Mémoire', true) + '<p class="empty">Module à définir ensemble.</p>'; };

function table(rows, cols) {
  var h = '<table class="ft">', per = Math.ceil(rows.length / cols);
  for (var r = 0; r < per; r++) {
    h += '<tr>';
    for (var c = 0; c < cols; c++) { var x = rows[c * per + r]; h += x ? '<td>' + x[0] + '</td><td><b>' + x[1] + '</b></td>' : '<td></td><td></td>'; }
    h += '</tr>';
  }
  return h + '</table>';
}
function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }
var FICHES = [
  { t: 'Carrés de 1 à 100', html: function () { return table(range(1, 100).map(function (x) { return [x + '²', fmtNum(x * x)]; }), 2); } },
  { t: 'Cubes de 1 à 20', html: function () { return table(range(1, 20).map(function (x) { return [x + '³', fmtNum(x * x * x)]; }), 2); } },
  { t: 'Puissances de 2 et de 3', html: function () {
    return table(range(0, 20).map(function (x) { return ['2' + sup(x), fmtNum(Math.pow(2, x))]; }), 2) + '<br>' +
      table(range(0, 12).map(function (x) { return ['3' + sup(x), fmtNum(Math.pow(3, x))]; }), 2);
  } },
  { t: 'Fractions usuelles', html: function () {
    return table(range(2, 20).map(function (x) { return ['1/' + x, fmtNum(1 / x, 4)]; }), 2) +
      '<p>Septièmes : 1/7 = 0,142857… puis 2/7 = 0,285714…, 3/7 = 0,428571… (même cycle décalé).</p>' +
      '<p>Neuvièmes : a/9 = 0,aaa… ; onzièmes : a/11 = 0,(9a)(9a)… (ex. 3/11 = 0,2727…).</p>';
  } },
  { t: 'Produits à 2 chiffres', html: function () {
    return '<ul>' +
      '<li><b>Finit par 5</b> : (10a + 5)² = 100 · a(a + 1) + 25. Ex. 65² = 4225.</li>' +
      '<li><b>Proche de 50</b> : (50 + k)² = 2500 + 100k + k². Ex. 53² = 2809.</li>' +
      '<li><b>Proche de 100</b> : (100 − k)² = 10 000 − 200k + k². Ex. 97² = 9409.</li>' +
      '<li><b>Autour d’un milieu</b> : a × b = m² − d², m = (a + b)/2, d = (b − a)/2. Ex. 47 × 53 = 2500 − 9 = 2491.</li>' +
      '<li><b>Même dizaine, unités de somme 10</b> : 43 × 47 = (4 × 5 | 3 × 7) = 2021.</li>' +
      '<li><b>× 11</b> : on écrit les chiffres et leur somme au milieu. Ex. 72 × 11 = 792.</li>' +
      '<li><b>Croisé</b> : (10a + b)(10c + d) = 100ac + 10(ad + bc) + bd.</li>' +
      '<li><b>× 25</b> = × 100 ÷ 4 ; <b>× 5</b> = × 10 ÷ 2 ; <b>× 9</b> = × 10 − x ; <b>× 99</b> = × 100 − x.</li></ul>';
  } },
  { t: 'Racines et pourcentages', html: function () {
    return '<ul><li><b>Racine approchée</b> : √x ≈ a + (x − a²)/(2a), avec a² le carré parfait le plus proche. Ex. √50 ≈ 7 + 1/14 ≈ 7,07.</li>' +
      '<li><b>Pourcentages</b> : x % de y = y % de x. Ex. 16 % de 25 = 25 % de 16 = 4.</li></ul>';
  } }
];

// Lecture d'un graphique au doigt (ou à la souris) : point le plus proche, trait vertical, étiquette.
function scrub(svg, clientX) {
  var pts; try { pts = JSON.parse(svg.getAttribute('data-pts')); } catch (e) { return; }
  if (!pts || !pts.length) return;
  var r = svg.getBoundingClientRect(), x = (clientX - r.left) / r.width * 340, best = pts[0];
  pts.forEach(function (p) { if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; });
  var cr = svg.querySelector('.cross'), se = svg.querySelector('.sel'), tip = svg.querySelector('.tip');
  cr.setAttribute('x1', best[0]); cr.setAttribute('x2', best[0]); cr.setAttribute('y1', best[1]); cr.style.display = '';
  se.setAttribute('cx', best[0]); se.setAttribute('cy', best[1]); se.style.display = '';
  var tx = tip.querySelector('text'), rc = tip.querySelector('rect');
  tx.textContent = best[3]; tip.style.display = '';
  var tw = Math.max(60, tx.getComputedTextLength ? tx.getComputedTextLength() + 16 : best[3].length * 6.5);
  var left = Math.min(Math.max(best[0] - tw / 2, 2), 338 - tw), top = best[1] - 34 < 0 ? best[1] + 12 : best[1] - 34;
  rc.setAttribute('width', tw); rc.setAttribute('x', 0); tip.setAttribute('transform', 'translate(' + left.toFixed(1) + ',' + top.toFixed(1) + ')');
  tx.setAttribute('x', tw / 2); tx.setAttribute('text-anchor', 'middle');
  var foot = svg.nextElementSibling;
  if (foot && foot.className === 'chartfoot') foot.innerHTML = '<button class="link" data-act="dayof" data-arg="' + best[2] + '">Voir les parties du ' + dayLabel(best[2]).toLowerCase() + ' →</button>';
}
// Historique : glisser une partie vers la gauche fait apparaître « Supprimer ».
var sw = null;
function closeSwipes(except) {
  [].forEach.call(document.querySelectorAll('.swipe.open'), function (el) { if (el !== except) { el.className = 'swipe'; el.lastChild.style.transform = ''; } });
}
document.addEventListener('touchstart', function (e) {
  var row = e.target.closest ? e.target.closest('.swipe') : null;
  if (!row || e.target.closest('.swdel')) { if (!row) closeSwipes(); return; }
  closeSwipes(row);
  sw = { row: row, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, dir: null, base: row.className.indexOf('open') >= 0 ? -96 : 0 };
}, { passive: true });
document.addEventListener('touchmove', function (e) {
  if (!sw) return;
  var dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  if (!sw.dir && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) sw.dir = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
  if (sw.dir !== 'h') return;
  sw.dx = dx; var x = Math.max(-120, Math.min(0, sw.base + dx));
  sw.row.lastChild.style.transition = 'none'; sw.row.lastChild.style.transform = 'translateX(' + x + 'px)';
}, { passive: true });
document.addEventListener('touchend', function () {
  if (!sw) return;
  var r = sw.row, fg = r.lastChild, open = sw.dir === 'h' ? sw.base + sw.dx < -48 : sw.base < 0;
  fg.style.transition = ''; fg.style.transform = open ? 'translateX(-96px)' : '';
  r.className = open ? 'swipe open' : 'swipe';
  if (sw.dir === 'h') { r.setAttribute('data-moved', '1'); setTimeout(function () { r.removeAttribute('data-moved'); }, 350); }
  sw = null;
});
var scrubbing = null;
document.addEventListener('pointerdown', function (e) {
  var svg = e.target.closest ? e.target.closest('svg.chart') : null;
  if (svg) { scrubbing = svg; scrub(svg, e.clientX); }
});
document.addEventListener('pointermove', function (e) {
  var svg = scrubbing || (e.pointerType === 'mouse' && e.target.closest ? e.target.closest('svg.chart') : null);
  if (svg) scrub(svg, e.clientX);
});
document.addEventListener('pointerup', function () { scrubbing = null; });
document.addEventListener('pointercancel', function () { scrubbing = null; });

// ---------- Fenêtres de dialogue dans le style de l'appli (au lieu de celles du navigateur) ----------
function dialog(msg, opts) {
  opts = opts || {};
  var old = document.getElementById('modal'); if (old) old.remove();
  var m = document.createElement('div'); m.id = 'modal';
  m.innerHTML = '<div class="mveil"></div><div class="mbox"><p>' + esc(msg).replace(/\n/g, '<br>') + '</p><div class="mbtns">' +
    (opts.cancel === false ? '' : '<button class="ghost" data-m="0">' + esc(opts.cancelLabel || 'Annuler') + '</button>') +
    '<button class="' + (opts.danger ? 'mok danger' : 'mok') + '" data-m="1">' + esc(opts.ok || 'OK') + '</button></div></div>';
  document.body.appendChild(m);
  m.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-m]') : null;
    if (!b && !e.target.classList.contains('mveil')) return;
    e.stopPropagation(); m.remove();
    if (b && b.getAttribute('data-m') === '1') { if (opts.onOk) opts.onOk(); } else if (opts.onCancel) opts.onCancel();
  });
}
function ask(msg, ok, onOk, danger) { dialog(msg, { ok: ok, onOk: onOk, danger: danger }); }
function info(msg) { dialog(msg, { cancel: false }); }

// ---------- Export / import ----------
function csvCell(v) { v = String(v === undefined || v === null ? '' : v); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function csv(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n') + '\n'; }
function sorted() { return S.games.slice().sort(function (a, b) { return a.t - b.t; }); }
// Partage d'un fichier (menu de partage du téléphone), sinon téléchargement.
// Chrome Android ne partage pas les .json déclarés comme tels : on réessaie en texte brut.
function shareFile(name, text, type, onOk) {
  function download() {
    try {
      var blob = new Blob([text], { type: type }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      if (onOk) onOk();
    } catch (e) { info('Export impossible : ' + e); }
  }
  var files = null;
  try {
    [type, 'text/plain'].some(function (t) {
      var f = [new File([text], name, { type: t })];
      if (navigator.canShare && navigator.canShare({ files: f })) { files = f; return true; }
      return false;
    });
  } catch (e) { files = null; }
  if (!files) { download(); return; }
  navigator.share({ files: files, title: name }).then(function () { if (onOk) onOk(); })
    .catch(function (e) { if (!e || e.name !== 'AbortError') download(); });   // annulé par l'utilisateur : rien
}
function fileStem() { return 'calcul_' + (S.profile ? S.profile.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '_' : '') + dayKey(Date.now()); }
function exportGames() {
  var rows = [['profil', 'date', 'heure', 'categorie_id', 'categorie', 'seed', 'mode', 'duree_ou_nombre', 'score', 'temps_total_s']];
  sorted().forEach(function (g) { rows.push([g.profile || S.profile, dayKey(g.t), hhmm(g.t), g.pid, presetName(g.pid, g.pname), g.seed, g.mode === 'count' ? 'questions' : 'temps', g.dur, g.score, (g.el / 1000).toFixed(1)]); });
  shareFile(fileStem() + '_parties.csv', csv(rows), 'text/csv');
}
function exportQuestions() {
  var rows = [['profil', 'partie_id', 'date', 'heure', 'categorie', 'seed', 'num', 'operation', 'question', 'reponse', 'temps_ms', 'corrections', 'repondue', 'saisie']];
  sorted().forEach(function (g) {
    g.qs.forEach(function (x, i) { rows.push([g.profile || S.profile, g.id, dayKey(g.t), hhmm(g.t), presetName(g.pid, g.pname), g.seed, i + 1, x[0], x[1], x[2], x[3], x[4] || 0, 1, '']); });
    if (g.last) { var x = g.last; rows.push([g.profile || S.profile, g.id, dayKey(g.t), hhmm(g.t), presetName(g.pid, g.pname), g.seed, g.qs.length + 1, x[0], x[1], x[2], x[3], x[4] || 0, 0, x[5]]); }
  });
  shareFile(fileStem() + '_questions.csv', csv(rows), 'text/csv');
}
function importsHtml() {
  var by = {}; S.games.forEach(function (g) { if (g.imported) by[g.pid] = (by[g.pid] || 0) + 1; });
  var k = Object.keys(by); if (!k.length) return '';
  return '<div class="card"><h3>Scores importés</h3><p class="note">Pour annuler un import (par exemple dans la mauvaise catégorie) : supprimez-le ici, puis réimportez.</p>' +
    k.map(function (pid) { return '<div class="kv"><span>' + esc(presetName(pid)) + ' : ' + by[pid] + ' partie' + (by[pid] > 1 ? 's' : '') + '</span><button class="link danger" data-act="delimp" data-arg="' + pid + '">Supprimer</button></div>'; }).join('') + '</div>';
}
function backupAge() { var t = lsGet('lastBackup', 0); return t ? Math.floor((Date.now() - t) / 864e5) : null; }
function backupText() { var a = backupAge(); return a === null ? 'jamais' : a === 0 ? 'aujourd’hui' : a === 1 ? 'hier' : 'il y a ' + a + ' jours'; }
function exportBackup() {
  shareFile(fileStem() + '_sauvegarde.json', JSON.stringify({ app: 'calcul', v: 1, profile: S.profile, presets: S.custom, goals: S.goals, games: sorted(), probas: (typeof PB !== 'undefined' ? PB.log : []), code: (typeof CD !== 'undefined' ? CD.log : []) }), 'application/json',
    function () { lsSet('lastBackup', Date.now()); if (S.view === 'settings') render(); });
}
function importBackup(file) {
  var rd = new FileReader();
  rd.onload = function () {
    try {
      var d = JSON.parse(rd.result);
      if (!d || !Array.isArray(d.games)) throw new Error('format inconnu');
      var have = {}; S.games.forEach(function (g) { have[g.id] = 1; });
      var add = d.games.filter(function (g) { return g && g.id && !have[g.id] && Array.isArray(g.qs); });
      var ids = {}; S.custom.forEach(function (p) { ids[p.id] = 1; });
      (d.presets || []).forEach(function (p) { if (p && p.id && !ids[p.id]) S.custom.push(p); });
      lsSet('presets', S.custom);
      if (d.goals) { Object.keys(d.goals).forEach(function (k) { if (!(k in S.goals)) S.goals[k] = d.goals[k]; }); lsSet('goals', S.goals); }
      var np = 0;
      if (Array.isArray(d.probas) && typeof PB !== 'undefined') {
        var seenT = {}; PB.log.forEach(function (x) { seenT[x.t + '|' + (x.id || x.ref)] = 1; });
        d.probas.forEach(function (x) { if (x && x.t && !seenT[x.t + '|' + (x.id || x.ref)]) { PB.log.push(x); np++; } });
        PB.log.sort(function (a, b) { return a.t - b.t; }); pbSave();
      }
      var nc = 0;
      if (Array.isArray(d.code) && typeof CD !== 'undefined') {
        var seenC = {}; CD.log.forEach(function (x) { seenC[x.t + '|' + x.id] = 1; });
        d.code.forEach(function (x) { if (x && x.t && !seenC[x.t + '|' + x.id]) { CD.log.push(x); nc++; } });
        CD.log.sort(function (a, b) { return a.t - b.t; }); cdSave();
      }
      DB.putMany(add).then(function () { S.games = S.games.concat(add); info(add.length + ' partie(s) importée(s)' + (np ? ', ' + np + ' tentative(s) de probas' : '') + (nc ? ', ' + nc + ' tentative(s) de code' : '') + '.'); render(); });
    } catch (e) { info('Fichier illisible : ' + e.message); }
  };
  rd.readAsText(file);
}

// Anciens scores (date,score) : une partie sans détail par ligne. Identifiants stables,
// donc réimporter le même fichier (ou une version complétée) ne crée pas de doublons.
function importScores(file, pid) {
  var p = presetById(pid), rd = new FileReader();
  rd.onload = function () {
    var lines = String(rd.result).split(/\r?\n/), perDay = {}, add = [], bad = 0;
    var have = {}; S.games.forEach(function (g) { have[g.id] = 1; });
    lines.forEach(function (l) {
      var m = /^\s*(\d{4})-(\d{2})-(\d{2})\s*[,;]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(l);
      if (!m) { if (l.trim() && !/^\s*date/i.test(l)) bad++; return; }
      var k = m[1] + '-' + m[2] + '-' + m[3], i = perDay[k] = (perDay[k] || 0) + 1;
      var id = 'imp-' + pid + '-' + k + '-' + i;
      if (have[id]) return;
      var t = new Date(+m[1], +m[2] - 1, +m[3], 12, 0).getTime() + i * 60000;
      var score = parseFloat(m[4].replace(',', '.'));
      add.push({ id: id, t: t, pid: pid, pname: p.name, seed: '', mode: p.mode, dur: p.mode === 'count' ? p.count : p.duration,
        score: p.mode === 'count' ? p.count : score, el: p.mode === 'count' ? score * 1000 : p.duration * 1000, qs: [], imported: true, profile: S.profile });
    });
    DB.putMany(add).then(function () {
      S.games = S.games.concat(add);
      info(add.length + ' partie(s) importée(s) dans « ' + p.name + ' »' + (bad ? ' ; ' + bad + ' ligne(s) illisible(s) ignorée(s)' : '') + '. (Annulable dans « Scores importés ».)');
      render();
    });
  };
  rd.readAsText(file);
}

// ---------- Actions ----------
var ACT = {
  tab: function (a) {
    if (a === 'book') {
      // Ouvrir le livre ferme d'abord l'écran secondaire en cours (réglages, détail…).
      if (S.sheet !== 'book' && ['play', 'hist', 'stats'].indexOf(S.view) < 0) setTab(S.tab);
      S.sheet = S.sheet === 'book' ? null : 'book'; render(); return;
    }
    S.sheet = null; setTab(a);
  },
  back: function () { back(); },
  menu: function () { S.sheet = 'play'; renderSheet(); },
  statsmenu: function () { S.sheet = 'stats'; renderSheet(); },
  closesheet: function () { S.sheet = null; render(); },
  pick: function (id, el) {
    var mode = el.getAttribute('data-mode');
    if (mode === 'stats') S.statsPid = id; else { S.sel = id; lsSet('sel', id); }
    S.sheet = null; render();
  },
  fav: function (id) {
    var i = S.favs.indexOf(id);
    if (i >= 0) S.favs.splice(i, 1); else S.favs.push(id);
    lsSet('favs', S.favs); renderSheet();
  },
  settings: function () { go('settings'); },
  start: function () {
    var inp = $('#seed'); S.seed = inp ? inp.value.trim() : '';
    startGame(presetById(S.sel) || BUILTIN[0], S.seed);
  },
  again: function () { var g = gameById(S.args.id); startAfterResult(g.pid, ''); },
  sameseed: function (seed, el) {
    var pid = el.getAttribute('data-pid') || (S.args && S.args.id && gameById(S.args.id).pid);
    startAfterResult(pid, seed);
  },
  quit: function () {
    if (G && G.started) { ask('Abandonner la partie ?\nElle ne sera pas enregistrée.', 'Abandonner', quitNow, true); return; }
    quitNow();
  },
  game: function (id) { go('gamedetail', { id: id }); },
  delgame: function (id) {
    ask('Supprimer définitivement cette partie ?', 'Supprimer', function () {
      DB.del(id).then(function () { S.games = S.games.filter(function (g) { return g.id !== id; }); back(); });
    }, true);
  },
  swdel: function (id) {
    ask('Supprimer définitivement cette partie ?', 'Supprimer', function () {
      DB.del(id).then(function () { S.games = S.games.filter(function (g) { return g.id !== id; }); render(); });
    }, true);
  },
  histpid: function (p) { S.histPid = p; render(); },
  histof: function (p) { S.histPid = p; S.sheet = null; setTab('hist'); },
  day: function (k) {
    var cur = S.openDays[k];
    if (cur === undefined) { var first = null; S.games.forEach(function (g) { if (S.histPid === 'all' || g.pid === S.histPid) { var d = dayKey(g.t); if (!first || d > first) first = d; } }); cur = k === first; }
    S.openDays[k] = !cur; render();
  },
  dayof: function (k) { S.histPid = S.statsPid || 'all'; S.openDays = {}; S.openDays[k] = true; setTab('hist'); },
  range: function (r) { S.range = r; render(); },
  op: function (op) { go('op', { op: op }); },
  edit: function (id) {
    var p = presetById(id), builtin = BUILTIN.indexOf(p) >= 0;
    var copy = JSON.parse(JSON.stringify(p));
    if (builtin) { copy.id = 'c' + Date.now().toString(36); copy.name += ' (copie)'; copy.short = (copy.short || copy.name) + '*'; copy.group = 'Custom'; }
    S.sheet = null; go('edit', { p: copy, builtin: builtin, isNew: false });
  },
  newpreset: function () {
    S.sheet = null;
    go('edit', { p: { id: 'c' + Date.now().toString(36), name: 'Mon réglage', short: 'Custom', group: 'Custom', mode: 'time', duration: 120, count: 20, ops: [{ op: 'mul', p: { a: [2, 12], b: [2, 100] } }] }, isNew: true });
  },
  emode: function (m) { readEditor(); S.args.p.mode = m; render(); },
  esave: function () {
    readEditor();
    var p = S.args.p;
    if (!p.ops.length) { info('Cochez au moins une opération.'); return; }
    var i = -1; S.custom.forEach(function (c, j) { if (c.id === p.id) i = j; });
    var old = i >= 0 ? S.custom[i] : null;
    var played = S.games.some(function (g) { return g.pid === p.id; });
    if (old && played && cfgKey(old) !== cfgKey(p)) {
      // Paramètres changés et parties existantes : l'ancienne version est gardée (archivée) pour ses stats.
      old.archived = true; old.name = old.name + ' (version jusqu’au ' + ddmm(Date.now()) + ')';
      p.id = 'c' + Date.now().toString(36); S.custom.push(p);
      if (S.favs.indexOf(old.id) >= 0) { S.favs.push(p.id); lsSet('favs', S.favs); }
    } else if (i >= 0) S.custom[i] = p; else S.custom.push(p);
    lsSet('presets', S.custom); S.sel = p.id; lsSet('sel', p.id);
    S.stack = []; try { history.go(-1); } catch (e) { } S.view = 'play'; S.tab = 'play'; render();
  },
  edel: function () {
    var id = S.args.p.id, played = S.games.some(function (g) { return g.pid === id; });
    ask(played ? 'Retirer ce réglage du menu ?\nIl est gardé (archivé) avec ses parties et ses statistiques.' : 'Supprimer ce réglage (jamais joué) ?',
      played ? 'Retirer' : 'Supprimer', function () { removePreset(id, played); }, true);
  },
  module: function (m) {
    S.sheet = null;
    if (m === 'calc') { setTab('play'); return; }
    go(m);
  },
  fiche: function (i) { go('fiche', { i: +i }); },
  csvgames: exportGames, csvqs: exportQuestions, backup: exportBackup,
  go: function () { beginGame(); },
  neg: function () { press('±'); focusAnswer(); },
  kbd: function (k) { S.kbd = k; lsSet('kbd', k); render(); },
  epreview: function () { refreshPreview(); },
  delimp: function (pid) {
    var ids = S.games.filter(function (g) { return g.imported && g.pid === pid; }).map(function (g) { return g.id; });
    ask('Supprimer les ' + ids.length + ' parties importées dans « ' + presetName(pid) + ' » ?\nLes parties jouées dans l’appli ne sont pas touchées.', 'Supprimer', function () {
      DB.tx('readwrite', function (st) { ids.forEach(function (id) { st.delete(id); }); }).then(function () {
        S.games = S.games.filter(function (g) { return ids.indexOf(g.id) < 0; }); render();
      });
    }, true);
  },
  slowpreset: function (pid) {
    var gs = S.games.filter(function (g) { return g.pid === pid; }), byOp = {}, seen = {}, items = [];
    gs.forEach(function (g) { g.qs.forEach(function (x) { (byOp[x[0]] = byOp[x[0]] || []).push(x[3]); }); });
    var med = {}; Object.keys(byOp).forEach(function (op) { med[op] = median(byOp[op]); });
    var all = []; gs.forEach(function (g) { g.qs.forEach(function (x) { all.push(x); }); });
    all.sort(function (a, b) { return b[3] / med[b[0]] - a[3] / med[a[0]]; });
    all.forEach(function (x) {
      if (items.length >= 30 || seen[x[1]]) return; seen[x[1]] = 1;
      var ans = String(x[2]).replace(/\u202f/g, ''); if (ans.indexOf(',') >= 0) ans = ans.replace(/0+$/, '').replace(/,$/, '');
      items.push([x[0], x[1], ans, x[5] || 0]);
    });
    var p = { id: 'c' + Date.now().toString(36), name: 'Questions lentes · ' + presetShort(pid) + ' · ' + ddmm(Date.now()), short: 'Lentes ' + presetShort(pid),
      group: 'Custom', mode: 'time', duration: 120, ops: [{ op: 'list', p: { items: items } }] };
    S.custom.push(p); lsSet('presets', S.custom); S.sel = p.id; lsSet('sel', p.id);
    info('Réglage créé avec ' + items.length + ' questions.\nIl est sélectionné dans Jouer (groupe Custom).');
  },
  wipe: function () {
    ask('Effacer TOUTES les parties de cet appareil ?', 'Continuer', function () {
      ask('Vraiment ? Pensez à exporter une sauvegarde avant.', 'Tout effacer', function () { DB.clear().then(function () { S.games = []; render(); }); }, true);
    }, true);
  }
};
function startAfterResult(pid, seed) {
  var p = presetById(pid);
  function run() { S.stack = []; S.view = 'play'; S.tab = 'play'; startGame(p || BUILTIN[0], p ? seed : ''); }
  if (!p) { ask('Ce réglage n’existe plus sur cet appareil : impossible de rejouer cette seed.\nLancer une partie Zetamac défaut à la place ?', 'Lancer', run); return; }
  run();
}

document.addEventListener('click', function (e) {
  if (S.view === 'game' && G && G.started && !G.done && S.kbd === 'system' && !(e.target.closest && e.target.closest('[data-act]'))) focusAnswer();
  var el = e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var srow = el.closest('.swipe');
  if (srow && el.className.indexOf('swdel') < 0 && (srow.hasAttribute('data-moved') || srow.className.indexOf('open') >= 0)) { e.preventDefault(); closeSwipes(); return; }
  var f = ACT[el.getAttribute('data-act')];
  if (f) { e.preventDefault(); f(el.getAttribute('data-arg'), el); }
});
// Pavé : réaction au toucher (sans attendre le clic) ; souris en repli.
function keyFrom(e) { var el = e.target.closest ? e.target.closest('[data-key]') : null; return el ? el.getAttribute('data-key') : null; }
document.addEventListener('touchstart', function (e) { var k = keyFrom(e); if (k) { e.preventDefault(); press(k); } }, { passive: false });
document.addEventListener('mousedown', function (e) { var k = keyFrom(e); if (k) { e.preventDefault(); press(k); } });
document.addEventListener('keydown', function (e) {
  if (S.view !== 'game' || !G || G.done) return;
  var k = e.key;
  if (!G.started) { if (k === 'Enter' || k === ' ') { beginGame(); e.preventDefault(); } else if (k === 'Escape') ACT.quit(); return; }
  if (S.kbd === 'system') { if (k === 'Escape') ACT.quit(); else if (k === 'Enter') e.preventDefault(); return; }
  if (/^[0-9]$/.test(k)) press(k);
  else if (k === ',' || k === '.') press(',');
  else if (k === '-') press('−');
  else if (k === 'Backspace') press('⌫');
  else if (k === 'Escape') ACT.quit();
  else return;
  e.preventDefault();
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'pacebar') { S.paceBar = e.target.checked; lsSet('paceBar', S.paceBar); }
  if (e.target.id === 'profile') { S.profile = e.target.value.trim(); lsSet('profile', S.profile); }
  if (e.target.classList && e.target.classList.contains('goalin')) {
    var gv = parseFloat(e.target.value.replace(',', '.')), gp = e.target.getAttribute('data-pid');
    if (gv > 0) S.goals[gp] = gv; else delete S.goals[gp];
    lsSet('goals', S.goals);
  }
  if (e.target.id === 'restore' && e.target.files[0]) importBackup(e.target.files[0]);
  if (e.target.id === 'impcsv' && e.target.files[0]) importScores(e.target.files[0], $('#imp-pid').value);
  if (e.target.matches && e.target.matches('.echk input')) e.target.closest('.eop').className = 'eop' + (e.target.checked ? ' on' : '');
  if (S.view === 'edit' && e.target.closest && (e.target.closest('.eop') || e.target.id === 'e-dur' || e.target.id === 'e-count')) refreshPreview();
});
document.addEventListener('input', function (e) {
  if (e.target.id === 'ansin') { onNativeInput(e.target); return; }
  if (e.target.id === 'seed') S.seed = e.target.value.trim();
  if (S.view === 'edit' && e.target.closest && e.target.closest('.eparams')) refreshPreview();
});

// ---------- Démarrage ----------
(function init() {
  try { history.replaceState({ d: 0 }, ''); } catch (e) { }
  DB.open().then(DB.all).then(function (gs) { S.games = gs || []; render(); })
    .catch(function (e) { render(); info('Stockage indisponible (navigation privée ?) : ' + e); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () { });
})();
