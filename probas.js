'use strict';
/* Module « Probas » : problèmes (probas-data.js), sites d'entraînement, historique et stats.
   Les tentatives sont gardées sur le téléphone (localStorage « cm.probas ») et incluses
   dans la sauvegarde JSON de l'appli. */

var PB = { log: lsGet('probas', []), cur: null, t0: 0, topic: 'all' };
function pbSave() { lsSet('probas', PB.log); }
function pbById(id) { for (var i = 0; i < PB_PROBLEMS.length; i++) if (PB_PROBLEMS[i].id === id) return PB_PROBLEMS[i]; return null; }
function pbStars(d) { return '★★★'.slice(0, d) + '<span class="pbdim">' + '★★★'.slice(d) + '</span>'; }
function pbTries(id) { return PB.log.filter(function (x) { return x.src === 'bank' && x.id === id; }); }
// État d'un problème : 'new' (jamais fait), 'ok' (dernière tentative réussie), 'ko' (ratée).
function pbState(id) { var t = pbTries(id); return t.length ? (t[t.length - 1].ok ? 'ok' : 'ko') : 'new'; }
function pbDot(id) { var s = pbState(id); return '<i class="pbdot ' + s + '"></i>'; }

// Problème suivant : d'abord les jamais faits, puis les ratés, puis la réussite la plus ancienne.
function pbNext() {
  var list = PB_PROBLEMS.filter(function (p) { return PB.topic === 'all' || p.topic === PB.topic; });
  if (!list.length) return null;
  function last(p) { var t = pbTries(p.id); return t.length ? t[t.length - 1].t : 0; }
  var fresh = list.filter(function (p) { return pbState(p.id) === 'new'; });
  if (fresh.length) return fresh[0];
  var ko = list.filter(function (p) { return pbState(p.id) === 'ko'; }).sort(function (a, b) { return last(a) - last(b); });
  if (ko.length) return ko[0];
  return list.slice().sort(function (a, b) { return last(a) - last(b); })[0];
}

// Lit « 8/107 », « 0,075 », « 7,5 % », « 1e-3 ».
function pbParse(s) {
  s = String(s).trim().replace(/\s/g, '').replace(/,/g, '.');
  if (!s) return NaN;
  var pct = /%$/.test(s); if (pct) s = s.slice(0, -1);
  var v;
  if (s.indexOf('/') > 0) { var f = s.split('/'); v = parseFloat(f[0]) / parseFloat(f[1]); }
  else v = Number(s);
  return pct ? v / 100 : v;
}
function pbCheck(p, raw) {
  var v = pbParse(raw); if (!isFinite(v)) return null;
  var tol = p.a.tol || 0;
  return tol ? Math.abs(v - p.a.v) <= tol * Math.max(Math.abs(p.a.v), 1e-12) : Math.abs(v - p.a.v) < 1e-9;
}
function pbRecord(ok) {
  var p = PB.cur.p;
  PB.log.push({ t: Date.now(), src: 'bank', id: p.id, topic: p.topic, diff: p.diff, ok: !!ok, ms: Date.now() - PB.t0, ans: PB.cur.ans || '' });
  pbSave(); PB.cur.done = true; PB.cur.ok = !!ok; render();
}

function pbStatsHtml() {
  var n = PB.log.length, ok = PB.log.filter(function (x) { return x.ok; }).length;
  var wk = PB.log.filter(function (x) { return x.t > Date.now() - 7 * 864e5; }).length;
  var seen = {}; PB.log.forEach(function (x) { if (x.src === 'bank') seen[x.id] = 1; });
  var h = '<div class="card"><h3>Où j’en suis</h3>' +
    '<div class="kv"><span>Problèmes tentés (appli)</span><b>' + Object.keys(seen).length + ' / ' + PB_PROBLEMS.length + '</b></div>' +
    '<div class="kv"><span>Tentatives, tous sites</span><b>' + n + '</b></div>' +
    '<div class="kv"><span>Réussite</span><b>' + (n ? Math.round(ok / n * 100) + ' %' : '–') + '</b></div>' +
    '<div class="kv"><span>Ces 7 derniers jours</span><b>' + wk + '</b></div>';
  var by = {};
  PB.log.forEach(function (x) { var k = x.src === 'bank' ? x.topic : 'Sites : ' + x.site; by[k] = by[k] || [0, 0]; by[k][0]++; if (x.ok) by[k][1]++; });
  var ks = Object.keys(by).sort();
  if (ks.length) h += '<p class="note">Par thème (réussies / tentées)</p>' + ks.map(function (k) { return '<div class="kv"><span>' + esc(k) + '</span><b>' + by[k][1] + ' / ' + by[k][0] + '</b></div>'; }).join('');
  return h + '</div>';
}

VIEWS.probas = function () {
  var topics = ['all'].concat(PB_TOPICS.filter(function (t) { return PB_PROBLEMS.some(function (p) { return p.topic === t; }); }));
  var h = header('Probas', true) +
    '<div class="btnrow"><button class="ghost" data-act="pbsites">Sites</button><button class="ghost" data-act="pbhist">Historique</button></div>' +
    '<div class="chips">' + topics.map(function (t) { return '<button class="chip' + (PB.topic === t ? ' on' : '') + '" data-act="pbtopic" data-arg="' + esc(t) + '">' + (t === 'all' ? 'Tous' : esc(t)) + '</button>'; }).join('') + '</div>' +
    '<button class="start pbstart" data-act="pbnext">Problème suivant</button>' + pbStatsHtml() + '<div class="card"><h3>Problèmes</h3>';
  PB_PROBLEMS.filter(function (p) { return PB.topic === 'all' || p.topic === PB.topic; }).forEach(function (p) {
    h += '<button class="grow flat pbrow" data-act="pbopen" data-arg="' + p.id + '">' + pbDot(p.id) + '<span class="pbq">' + esc(p.q) + '</span><span class="pbst">' + pbStars(p.diff) + '</span></button>';
  });
  return h + '</div><p class="note">Problèmes tirés de vrais entretiens quant : ' + esc(PB_SOURCE.primer.name) + ', licence ' + PB_SOURCE.primer.lic + '. Solutions résumées et traduites.</p>';
};

VIEWS.pq = function () {
  var c = PB.cur, p = c.p, src = PB_SOURCE[p.src], tries = pbTries(p.id);
  var h = header(p.topic, true) + '<div class="card pbcard"><div class="pbmeta">' + pbStars(p.diff) + ' · ' + esc(p.ctx) +
    (tries.length ? ' · ' + tries.length + ' tentative' + (tries.length > 1 ? 's' : '') : '') + '</div><p class="pbtext">' + esc(p.q) + '</p></div>';
  if (!c.done && !c.show) {
    if (p.a.type === 'num') h += '<div class="card"><input id="pbans" class="field" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Réponse : 5/6, 0,83 ou 83 %">' +
      '<div class="btnrow"><button class="ghost" data-act="pbsubmit">Valider</button><button class="ghost" data-act="pbshow">Voir la solution</button></div></div>';
    else if (p.a.type === 'choice') h += '<div class="card"><div class="btnrow">' + p.a.opts.map(function (o, i) { return '<button class="ghost" data-act="pbchoice" data-arg="' + i + '">' + esc(o) + '</button>'; }).join('') + '</div>' +
      '<p class="note">Réfléchis d’abord à la justification, puis choisis.</p></div>';
    else h += '<div class="card"><p class="note">Question ouverte : cherche (sur papier ou à voix haute), puis compare avec la solution.</p><button class="ghost" data-act="pbshow">Voir la solution</button></div>';
    return h;
  }
  if (c.done) h += '<div class="pbverdict ' + (c.ok ? 'ok' : 'ko') + '">' + (c.ok ? 'Réussi' : 'Raté') + ' · ' + sec(PB.log[PB.log.length - 1].ms, 0) + ' s</div>';
  h += '<div class="card"><h3>Réponse</h3><p><b>' + esc(p.ans) + '</b></p><h3>Solution</h3><p class="pbsol">' + esc(p.sol) + '</p>' +
    '<p class="note">Source : <a href="' + src.url + '" target="_blank" rel="noopener">' + esc(src.name) + '</a> (' + src.lic + ')</p></div>';
  if (!c.done) h += '<div class="btnrow"><button class="ghost" data-act="pbself" data-arg="1">J’avais juste</button><button class="ghost danger" data-act="pbself" data-arg="0">J’avais faux</button></div>';
  else h += '<button class="start pbstart" data-act="pbnext">Problème suivant</button>';
  return h;
};

VIEWS.psites = function () {
  var h = header('Sites', true) + '<p class="sub">Leur contenu n’est pas recopié ici : fais les problèmes sur le site, puis note-les ci-dessous pour garder tout ton suivi au même endroit.</p>';
  PB_SITES.forEach(function (s) {
    h += '<div class="card"><h3><a href="' + s.url + '" target="_blank" rel="noopener">' + esc(s.name) + ' ↗</a></h3><p class="note">' + esc(s.desc) + '</p></div>';
  });
  h += '<div class="card"><h3>Noter un problème fait sur un site</h3>' +
    '<label class="lbl">Site<select id="pb-site" class="field">' + PB_SITES.map(function (s) { return '<option value="' + s.name + '">' + esc(s.name) + '</option>'; }).join('') + '<option value="Autre">Autre</option></select></label>' +
    '<label class="lbl">Problème (n°, titre ou lien)<input id="pb-ref" class="field" type="text" autocomplete="off"></label>' +
    '<label class="lbl">Difficulté<select id="pb-diff" class="field"><option value="1">Facile</option><option value="2">Moyen</option><option value="3">Difficile</option></select></label>' +
    '<label class="lbl">Temps (min)<input id="pb-min" class="field" type="text" inputmode="decimal" autocomplete="off"></label>' +
    '<label class="lbl">Note (facultatif)<input id="pb-note" class="field" type="text" autocomplete="off"></label>' +
    '<div class="btnrow"><button class="ghost" data-act="pbext" data-arg="1">Réussi</button><button class="ghost danger" data-act="pbext" data-arg="0">Raté</button></div></div>';
  return h;
};

VIEWS.phist = function () {
  var h = header('Historique probas', true);
  if (!PB.log.length) return h + '<p class="empty">Aucune tentative pour l’instant.</p>';
  var rows = PB.log.slice().reverse();
  return h + '<div class="card">' + rows.map(function (x, i) {
    var p = x.src === 'bank' ? pbById(x.id) : null;
    var title = p ? p.q : x.site + (x.ref ? ' · ' + x.ref : '');
    return '<div class="kv pbh"><span><i class="pbdot ' + (x.ok ? 'ok' : 'ko') + '"></i>' + ddmm(x.t) + ' ' + hhmm(x.t) + ' · ' + esc(title.length > 70 ? title.slice(0, 70) + '…' : title) +
      (x.note ? '<br><small>' + esc(x.note) + '</small>' : '') + '</span><b>' + (x.ms ? Math.round(x.ms / 60000 * 10) / 10 + ' min' : '') +
      ' <button class="link danger" data-act="pbdel" data-arg="' + (PB.log.length - 1 - i) + '">×</button></b></div>';
  }).join('') + '</div>';
};

function pbOpen(p) { PB.cur = { p: p, done: false, show: false }; PB.t0 = Date.now(); }
ACT.pbnext = function () { var p = pbNext(); if (!p) return; pbOpen(p); if (S.view === 'pq') { S.args = null; render(); window.scrollTo(0, 0); } else go('pq'); };
ACT.pbopen = function (id) { pbOpen(pbById(id)); go('pq'); };
ACT.pbtopic = function (t) { PB.topic = t; render(); };
ACT.pbsites = function () { go('psites'); };
ACT.pbhist = function () { go('phist'); };
ACT.pbshow = function () { PB.cur.show = true; render(); };
ACT.pbsubmit = function () {
  var el = $('#pbans'), raw = el ? el.value : '', r = pbCheck(PB.cur.p, raw);
  if (r === null) { info('Réponse illisible. Exemples : 5/6, 0,83, 83 %.'); return; }
  PB.cur.ans = raw; pbRecord(r);
};
ACT.pbchoice = function (i) { PB.cur.ans = PB.cur.p.a.opts[+i]; pbRecord(+i === PB.cur.p.a.ok); };
ACT.pbself = function (v) { pbRecord(v === '1'); };
ACT.pbext = function (v) {
  var site = $('#pb-site').value, ref = $('#pb-ref').value.trim(), mn = parseFloat(($('#pb-min').value || '').replace(',', '.'));
  PB.log.push({ t: Date.now(), src: 'ext', site: site, ref: ref, diff: +$('#pb-diff').value, ok: v === '1', ms: mn > 0 ? Math.round(mn * 60000) : 0, note: $('#pb-note').value.trim() });
  pbSave(); info('Noté : ' + site + (ref ? ' · ' + ref : '') + (v === '1' ? ' (réussi).' : ' (raté).'));
  render();
};
ACT.pbdel = function (i) {
  ask('Supprimer cette tentative ?', 'Supprimer', function () { PB.log.splice(+i, 1); pbSave(); render(); }, true);
};
