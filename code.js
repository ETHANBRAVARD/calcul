'use strict';
/* Module « Code » : un problème → quelle structure ou technique ? (données : code-data.js)
   Tentatives gardées dans localStorage « cm.code » et incluses dans la sauvegarde JSON. */

var CD = { log: lsGet('code', []), cur: null, t0: 0 };
function cdSave() { lsSet('code', CD.log); }
function cdById(id) { for (var i = 0; i < CD_PROBLEMS.length; i++) if (CD_PROBLEMS[i].id === id) return CD_PROBLEMS[i]; return null; }
function cdTries(id) { return CD.log.filter(function (x) { return x.id === id; }); }
function cdState(id) { var t = cdTries(id); return t.length ? (t[t.length - 1].ok ? 'ok' : 'ko') : 'new'; }

// D'abord les jamais vus (dans un ordre mélangé), puis les ratés, puis la réussite la plus ancienne.
function cdNext() {
  function last(p) { var t = cdTries(p.id); return t.length ? t[t.length - 1].t : 0; }
  var cand = CD_PROBLEMS.filter(function (p) { return cdState(p.id) === 'new'; });
  if (!cand.length) cand = CD_PROBLEMS.filter(function (p) { return cdState(p.id) === 'ko'; });
  if (cand.length) return cand[Math.floor(Math.random() * cand.length)];
  return CD_PROBLEMS.slice().sort(function (a, b) { return last(a) - last(b); })[0];
}

VIEWS.code = function () {
  var n = CD.log.length, ok = CD.log.filter(function (x) { return x.ok; }).length;
  var seen = {}; CD.log.forEach(function (x) { seen[x.id] = 1; });
  var miss = {}; CD.log.forEach(function (x) { if (!x.ok) miss[x.ans] = (miss[x.ans] || 0) + 1; });
  var h = header('Code', true) +
    '<p class="sub">Lis le problème, trouve la structure ou la technique qui le résout. Le code, c’est sur LeetCode.</p>' +
    '<button class="start pbstart" data-act="cdnext">Problème suivant</button>' +
    '<div class="card"><h3>Où j’en suis</h3>' +
    '<div class="kv"><span>Problèmes vus</span><b>' + Object.keys(seen).length + ' / ' + CD_PROBLEMS.length + '</b></div>' +
    '<div class="kv"><span>Réussite</span><b>' + (n ? Math.round(ok / n * 100) + ' % (' + ok + ' / ' + n + ')' : '–') + '</b></div>';
  var mk = Object.keys(miss).sort(function (a, b) { return miss[b] - miss[a]; }).slice(0, 3);
  if (mk.length) h += '<div class="kv"><span>Mauvais réflexes fréquents</span><b>' + mk.map(function (k) { return esc(cdLabel(k)); }).join(', ') + '</b></div>';
  h += '</div><div class="card"><h3>Problèmes</h3>';
  CD_PROBLEMS.forEach(function (p) {
    h += '<button class="grow flat pbrow" data-act="cdopen" data-arg="' + p.id + '"><i class="pbdot ' + cdState(p.id) + '"></i><span class="pbq"><b>' + p.lc + '. ' + esc(p.t) + '</b><br>' + esc(p.q) + '</span><span class="pbst">' + pbStars(p.diff) + '</span></button>';
  });
  return h + '</div>';
};

VIEWS.cq = function () {
  var c = CD.cur, p = c.p;
  var h = header('Quelle structure ?', true) + '<div class="card pbcard"><div class="pbmeta">' + pbStars(p.diff) + ' · LeetCode ' + p.lc + ' · ' + esc(p.t) + '</div><p class="pbtext">' + esc(p.q) + '</p></div>';
  if (!c.done) {
    return h + '<div class="cdgrid">' + CD_PATTERNS.map(function (x) { return '<button class="ghost cdopt" data-act="cdpick" data-arg="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  h += '<div class="pbverdict ' + (c.ok ? 'ok' : 'ko') + '">' + (c.ok ? 'Oui : ' + esc(cdLabel(c.ans)) : 'Non : ' + esc(cdLabel(c.ans)) + ' → ' + esc(cdLabel(p.ok[0]))) + '</div>' +
    '<div class="card"><h3>Le déclic</h3><p class="pbsol">' + esc(p.why) + '</p>' +
    (p.ok.length > 1 ? '<p class="note">Acceptés : ' + p.ok.map(cdLabel).map(esc).join(', ') + '.</p>' : '') +
    '<div class="kv"><span>Complexité visée</span><b>' + esc(p.cx) + '</b></div></div>' +
    '<button class="start pbstart" data-act="cdnext">Problème suivant</button>';
  return h;
};

function cdOpen(p) { CD.cur = { p: p, done: false }; CD.t0 = Date.now(); }
ACT.cdnext = function () { cdOpen(cdNext()); if (S.view === 'cq') { render(); window.scrollTo(0, 0); } else go('cq'); };
ACT.cdopen = function (id) { cdOpen(cdById(id)); go('cq'); };
ACT.cdpick = function (k) {
  var c = CD.cur; if (c.done) return;
  c.ans = k; c.ok = c.p.ok.indexOf(k) >= 0; c.done = true;
  CD.log.push({ t: Date.now(), id: c.p.id, ans: k, ok: c.ok, ms: Date.now() - CD.t0 });
  cdSave(); render(); window.scrollTo(0, 0);
};
