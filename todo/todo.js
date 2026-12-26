// TODO の一覧・済にする（データは日別支出の type=todolist・type=tododone&format=json）。
// 一覧の鍵 k はメールのリンク（#k=…）で受け取り、この端末に覚える。#d=… は「済にする」の行の鍵（その1行だけ済にできる）。
var LIST_KEY_NAME = 'kakei_todo_k';
// 前に読んだ一覧（開いたらまずこれを出し、新しい内容が届いたら差し替える。Apps Script の応答に数秒かかるため。2026-12-19c）
var LAST_NAME = 'kakei_todo_last';
var NEEDS_NAME = 'kakei_todo_needs';   // 要対応は別に取る（type=todoneeds。一覧と同時に呼んで、届いたら差し込む。2026-12-19d）。
                                       // 同じ日に読んだものは「確かめています」を付けて先に出す（2026-12-26h ユーザー。12-20f の「出さない」を変えた：
                                       // 押した行はすぐ消えるようになったため）
var needsNow = null;                   // 今出している要対応 { needs, notes, at, stale（前に読んだもの）, todoIds }
var listNow = null;                    // 今出している一覧（押した後は読み直さずにこれへ戻る。2026-12-26g）
var listStale = false, listErr = '';   // listNow が前に読んだものか・最新を読めなかった理由
var listAgain = false;                 // TODO.txt が作り直されていて一覧を読み直したか（1回だけ）
var view = '';   // 今の画面（list・done）。届いた一覧は一覧の画面のときだけ出す
var items = {};   // 済にするの鍵 → 行（一覧から押したときは、行を読み直さずに確認の画面を出す）
var h = kHash();
if (h.k) localStorage.setItem(LIST_KEY_NAME, h.k);
var listKey = localStorage.getItem(LIST_KEY_NAME) || '';

function setTitle(t) { document.getElementById('h').textContent = t; document.title = t; }

function card(it, cls, withBtn) {
  if (it.d) items[it.d] = it;
  if (withBtn && jobHides(it.d)) return '';
  return '<div class="card ' + cls + '"><div class="t">' + kEsc(it.title) + '</div>' +
    (it.when ? '<div class="w">' + kEsc(it.when) + '</div>' : '') +
    (it.detail ? '<div class="d">' + kEsc(it.detail) + '</div>' : '') +
    (withBtn && it.d ? '<button class="btn" data-d="' + kEsc(it.d) + '">済にする</button>' : '') + '</div>';
}

function showList() {
  setTitle('家計 TODO');
  if (!listKey) {
    kShow('<div class="warn">一覧の鍵がこの端末にありません。毎朝のメールの「TODO の一覧を開く」から一度開いてください（この端末に覚えます）。</div>');
    return;
  }
  view = 'list';
  var last = null;
  try { last = JSON.parse(localStorage.getItem(LAST_NAME) || 'null'); } catch (e) { last = null; }
  // 前に読んだ一覧は、同じ日に読んだものだけ出す（日が変わると今日・期限切れの欄が入れ替わるため。2026-12-20f ユーザー）
  if (last && !sameDay(last.at)) last = null;
  var nd = needsLast();
  needsNow = nd && sameDay(nd.at) ? { needs: nd.needs || [], notes: nd.notes || [], at: nd.at, stale: true } : null;   // 無ければ届くまで読み込み中の枠
  listNow = last; listStale = !!last; listErr = ''; listAgain = false;
  if (last) render(last, true); else kShow('<p class="loading">読み込んでいます（数秒かかります）</p>');
  loadList();
  loadNeeds(false);
}
var listSeq = 0;   // 後から呼んだ方だけを出す
function loadList() {
  var seq = ++listSeq;
  kApi({ type: 'todolist', k: listKey, needs: '0' }).then(function (d) {
    if (seq !== listSeq) return;
    try { localStorage.setItem(LAST_NAME, JSON.stringify(d)); } catch (e) {}
    listNow = d; listStale = false; listErr = '';
    if (view === 'list') render(d, false);
    todoMoved();
  }).catch(function (err) {
    if (seq !== listSeq) return;
    if (!listNow) { if (view === 'list') kError(err); return; }
    listErr = err && err.message ? err.message : String(err); listStale = true;
    var s = document.getElementById('stale');
    if (view === 'list' && s) { s.className = 'warn'; s.textContent = staleText(listNow); }
  });
}
function staleText(d) {
  return listErr ? '最新を読めませんでした（' + listErr + '）。下は ' + d.at + ' の内容です。' : '最新を読み込んでいます（下は ' + d.at + ' に読んだ内容）';
}
// 一覧は覚えた場所の TODO.txt を直接開くので、要対応が見つけた TODO.txt と違えば（作り直された）、一覧を1回だけ読み直す（2026-12-26h）
function todoMoved() {
  if (listAgain || listStale || !listNow || !listNow.todoIds || !needsNow || !needsNow.todoIds) return;
  if (listNow.todoIds.slice().sort().join() === needsNow.todoIds.slice().sort().join()) return;
  listAgain = true; loadList();
}
// 前に読んだ要対応（この端末に覚える）
function needsLast() { try { return JSON.parse(localStorage.getItem(NEEDS_NAME) || 'null'); } catch (e) { return null; } }
function needsSave(o) { try { localStorage.setItem(NEEDS_NAME, JSON.stringify(o)); } catch (e) { try { localStorage.removeItem(NEEDS_NAME); } catch (e2) {} } }
function dropLastNeed(nk) {   // 対応が終わった行は、覚えた分からも消す
  var nd = needsLast();
  if (!nd || !nd.needs) return;
  nd.needs = nd.needs.filter(function (x) { return x.d !== nk; });
  needsSave(nd);
}
var needsSeq = 0;   // 後から呼んだ方だけを出す
function loadNeeds(quiet) {
  var seq = ++needsSeq;
  kApi({ type: 'todoneeds', k: listKey }).then(function (n) {
    if (seq !== needsSeq) return;
    var now = new Date(), at = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
    needsNow = { needs: n.needs || [], notes: n.notes || [], at: at, stale: false, todoIds: n.todoIds };
    needsSave({ at: at, notes: needsNow.notes, needs: needsNow.needs.filter(function (x) { return !jobByKey(x.d, 'ok'); }) });
    if (view === 'list') renderNeeds();
    todoMoved();
  }).catch(function (err) {
    if (quiet || seq !== needsSeq) return;   // 書いた後の読み直しの失敗は、今の表示のまま
    var why = '読めませんでした（' + (err && err.message ? err.message : err) + '）。';
    if (needsNow && needsNow.stale) needsNow.err = '要対応の最新を' + why + '下は ' + needsNow.at + ' に読んだ内容です。「読み込み直す」で';
    else needsNow = { needs: [], notes: ['要対応を' + why + '「読み込み直す」で'], stale: false };
    if (view === 'list') renderNeeds();
  });
}
// 押した後（2026-12-26g）：一覧から来たときは、読み直さずに一覧へ戻る。メールから来たときは、受け付けたことだけ出す
function afterPress(t, x) {
  if (listKey && listNow) { view = 'list'; setTitle('家計 TODO'); return render(listNow, listStale); }
  setTitle('受け付けました');
  kShow(card({ title: t, detail: x }, 'over', false) + '<p>裏で書いています。結果は上に出ます。</p>' +
    '<p class="note">次の操作へ進んでも、この画面を閉じてもよい（書き込みは続きます。できたかは、次に家計の画面を開いたときに確かめて出します）。</p>' + backBtn());
}
// 裏で書いている行をもう一度開いたとき
function busyNow(k) {
  if (!jobByKey(k, 'run')) return false;
  setTitle('書いている途中です');
  kShow('<p>この行は、前に押した分を裏で書いています。結果は上に出ます。</p>' + backBtn());
  return true;
}
kJobs.onEnd = function (j) {
  if (j.s === 'ok' && j.kind === 'todo') dropLastItem(j.k);   // 前に読んだ一覧から済にした行だけ消す（2026-12-20a）
  if ((j.s === 'ok' || j.s === 'none') && j.kind !== 'todo') dropLastNeed(j.k);
  if (view !== 'list') return;
  if (j.kind === 'todo') { if (j.s !== 'ok' && listNow) render(listNow, listStale); return; }   // できなかった行を一覧に戻す
  renderNeeds();
  if (j.s !== 'ng' && !kJobs.list.some(function (x) { return x.s === 'run'; })) loadNeeds(true);   // 全部終わったら要対応を静かに読み直す
};
kJobs.onUndo = undoDone;
// できなかった分の［入力を直す］：入れた内容を入れたまま、入力の画面を出す
kJobs.onEdit = function (j) {
  view = 'done';
  var q = j.q, set = function (id, v) { var el = document.getElementById(id); if (el && v !== undefined) { el.value = v; if (el.onchange) el.onchange(); } };
  if (j.kind === 'bankfill') { showBankDone(j.k, j.d); set('desc', q.desc); set('amount', q.amount); return; }
  if (q.cat1 || q.mode || j.d.reg.mode !== 'one') showRegForm(j.k, j.d); else showRegister(j.k, j.d);
  set('shop', q.shop); set('key', q.key);
  var m = q.mode && document.querySelector('input[name=mode][value=' + q.mode + ']');
  if (m) { m.checked = true; m.onchange(); }
  set('cat1', q.cat1); set('cat2', q.cat2); set('name', q.name); set('note', q.note);
  var b = document.getElementById('branch');
  if (b && q.branch) {
    var has = Array.prototype.some.call(b.options, function (o) { return o.value === q.branch; });
    set('branch', has ? q.branch : '__new'); if (!has) set('branchNew', q.branch);
  }
};
// d.at（サーバーの「M/d HH:mm」）が、この端末の今日か
function sameDay(at) {
  var now = new Date();
  return String(at || '').split(' ')[0] === (now.getMonth() + 1) + '/' + now.getDate();
}

// 要対応の欄（#needs）だけを書き換える（一覧を描き直すと読んでいる位置が飛ぶため）
function renderNeeds() {
  var el = document.getElementById('needs');
  if (!el) return;
  var out = [];
  if (!needsNow) {
    out.push('<p class="loading">要対応を読み込んでいます（数秒かかります）</p>');
  } else {
    if (needsNow.err) out.push('<div class="warn">' + kEsc(needsNow.err) + '</div>');
    needsNow.notes.forEach(function (n) { out.push('<div class="warn">' + kEsc(n) + '</div>'); });
    var needs = needsNow.needs.filter(function (x) { return !jobHides(x.d); });
    if (needs.length) {
      out.push('<div class="sec">■ 要対応 ' + needs.length + '件' + (needsNow.stale && !needsNow.err ? '（' + kEsc(needsNow.at) + ' に読んだもの。確かめています…）' : '') + '</div>');
      needs.forEach(function (x) {
        out.push('<div class="card over"><div class="t">' + kEsc(x.title) + '</div>' +
          (x.detail ? '<div class="d">' + kEsc(x.detail) + '</div>' : '') +
          (x.d ? '<button class="btn" data-n="' + kEsc(x.d) + '">' + kEsc(x.btn || '登録しない（済にする）') + '</button>' : '') +
          (x.url ? '<a class="btn sub" href="' + kEsc(x.url) + '" target="_blank" rel="noopener">' + kEsc(x.urlText) + '</a>' : '') + '</div>');
      });
    } else if (!needsNow.stale) {
      out.push('<p class="note">要対応はありません</p>');
    } else if (!needsNow.err) {
      out.push('<p class="loading">要対応を確かめています（' + kEsc(needsNow.at) + ' に読んだときの残りはありません）</p>');
    }
  }
  el.innerHTML = out.join('');
}

function render(d, stale) {
  items = {};
    var out = ['<div id="list"></div>'];
    out.push(stale ? '<p class="' + (listErr ? 'warn' : 'loading') + '" id="stale">' + kEsc(staleText(d)) + '</p>' : '');
    (d.notes || []).forEach(function (n) { out.push('<div class="warn">' + kEsc(n) + '</div>'); });
    function sec(title, arr, cls) {
      arr = arr.filter(function (it) { return !jobHides(it.d); });
      if (!arr.length) return;
      out.push('<div class="sec">■ ' + kEsc(title) + ' ' + arr.length + '件</div>');
      arr.forEach(function (it) { out.push(card(it, cls, true)); });
    }
    sec('期限切れ', d.over, 'over');
    out.push('<div id="needs"></div>');   // 要対応（各タブ・置き場所。シートを開くボタン。2026-12-19b。中身は renderNeeds）
    sec('今日', d.today, 'today');
    sec('期間中', d.active, 'active');
    if (!d.over.length && !d.today.length && !d.active.length) out.push('<div class="ok">今日・期間中のものはありません</div>');
    if (d.later.length) {
      var n = d.later.reduce(function (s, g) { return s + g.items.length; }, 0);
      out.push('<div class="sec">■ これから ' + n + '件</div>');
      d.later.forEach(function (g, i) {   // 近い2か月は開いておく
        out.push('<details' + (i < 2 ? ' open' : '') + '><summary>' + kEsc(g.label) + '（' + g.items.length + '件）</summary>' +
          g.items.map(function (it) { return card(it, 'later', true); }).join('') + '</details>');
      });
    }
    if (d.monthly.length) {
      out.push('<details><summary>毎月・隔月・毎年のもの（' + d.monthly.length + '件）</summary>' +
        d.monthly.map(function (it) { return card(it, 'monthly', true); }).join('') + '</details>');   // 今月分を前もって済に（2026-12-20h）
    }
    if (d.done.length) {
      out.push('<details><summary>済んだもの（' + d.done.length + '件）</summary>' +
        d.done.map(function (t) { return '<div class="done">' + kEsc(t) + '</div>'; }).join('') + '</details>');
    }
    out.push('<button class="btn sub" onclick="showList()">読み込み直す</button>');
    out.push('<p class="note">' + kEsc(d.at) + ' の TODO.txt。書き足し・直しは TODO.txt で（<a href="' + kEsc(d.txtUrl) +
      '" target="_blank" rel="noopener">TODO.txt を開く</a>）。</p>');
    kShow(out.join(''));
    renderNeeds();
}

// 済にする：まず行を見せて確かめる（開いただけでは書き換えない）→ ボタンで書き換える
function showDone(dk) {
  view = 'done';
  if (busyNow(dk)) return;
  setTitle('この TODO を済にしますか');
  if (items[dk]) return ask(dk, items[dk]);   // 一覧から：行はもう手元にある（書き換えるときにサーバーでもう一度照らす）
  var cached = lastItem(dk);   // メールから：前に読んだ一覧にあれば、待たずに出す（2026-12-20a。書くときはサーバーで照らす）
  if (cached) return ask(dk, cached);
  var li = linkInfo('d', dk);   // メールのリンクが画面に出す文を持っていれば、それで出す（2026-12-20c）
  if (li && li.t) return ask(dk, { title: li.t, detail: li.x || '', when: li.w || '' });
  kShow('<p class="loading">読み込んでいます（数秒かかります）</p>');
  kApi({ type: 'tododone', format: 'json', k: dk }).then(function (d) {
    if (!d.found) return notFound();
    ask(dk, d);
  }).catch(kError);
}
// メールのリンクの i（行の識別子と画面に出すもの。JSON）。鍵がリンクのもの（name の値が key）のときだけ
function linkInfo(name, key) {
  if (h[name] !== key || !h.i) return null;
  try { return JSON.parse(h.i); } catch (e) { return null; }
}
// 要対応の行の i：一覧から押したときは一覧の JSON、メールからはリンク
function needsInfo(nk) {
  var hit = null;
  (needsNow ? needsNow.needs : []).forEach(function (x) { if (!hit && x.d === nk && x.i) hit = x.i; });
  return hit || linkInfo('n', nk);
}
// 済の取り消し：日付の行は TODO.txt の「済」を外す・毎月の行は今月分の印を消す・灯油は3日を戻す
function undoDone(j, btn) {
  btn.disabled = true; btn.textContent = '取り消しています…';
  kApi({ type: 'tododone', format: 'json', action: 'undo', k: j.k }).then(function (u) {
    if (!u.found) { j.s = 'none'; j.msg = '取り消せませんでした（TODO.txt の行が書き換わった・消えた）。TODO.txt で直してください。'; return jobsDraw(); }
    try { localStorage.removeItem(LAST_NAME); } catch (e) {}   // 一覧は読み直す
    jobDrop_(j); jobsDraw(); listNow = null;
    if (view === 'list') showList();
  }).catch(function (err) {
    btn.disabled = false; btn.textContent = '取り消す（押し間違えたとき）';
    j.msg = '取り消せませんでした（' + (err && err.message ? err.message : err) + '）'; jobsDraw();
  });
}
// 前に読んだ一覧（LAST_NAME）の済にできる行：over・today・active・later の中から鍵 dk の行を探す／消す
function lastLists(d) {
  var out = [d.over || [], d.today || [], d.active || []];
  (d.later || []).forEach(function (g) { out.push(g.items || []); });
  return out;
}
function lastItem(dk) {
  var d = null;
  try { d = JSON.parse(localStorage.getItem(LAST_NAME) || 'null'); } catch (e) { d = null; }
  if (!d) return null;
  var hit = null;
  lastLists(d).forEach(function (a) { a.forEach(function (it) { if (!hit && it.d === dk) hit = it; }); });
  return hit;
}
function dropLastItem(dk) {
  try {
    var d = JSON.parse(localStorage.getItem(LAST_NAME) || 'null');
    if (!d) return;
    lastLists(d).forEach(function (a) {
      for (var i = a.length - 1; i >= 0; i--) if (a[i].d === dk) a.splice(i, 1);
    });
    (d.later || []).forEach(function (g) { g.items = g.items || []; });
    d.later = (d.later || []).filter(function (g) { return g.items.length; });
    localStorage.setItem(LAST_NAME, JSON.stringify(d));
  } catch (e) { try { localStorage.removeItem(LAST_NAME); } catch (e2) {} }
}
function ask(dk, d) {
    kShow(card(d, 'active', false) + '<button class="btn" id="go">済にする</button>' + backBtn() +
      '<p class="note">やめるときは「TODO の一覧へ」を押すか、この画面を閉じるだけでよい（何も書き換えていません）。</p>');
    document.getElementById('go').onclick = function () {
      jobStart({ k: dk, kind: 'todo', q: { type: 'tododone', format: 'json', action: 'confirm', k: dk }, t: d.title, x: d.detail });
      afterPress(d.title, d.detail);
    };
}
// 要対応の「登録しない（済にする）」（カード通知・EC注文。type=needsdone。2026-12-19e）：行と書く内容を見せる → ボタンで書く
function showNeedsDone(nk) {
  view = 'done';
  if (busyNow(nk)) return;
  // 銀行：一覧・リンクが行の識別子と画面に出すものを持っていれば、Apps Script を呼ばずに出す（2026-12-20c。
  // まだ要対応か・どの行かは、書くときに銀行の Web アプリがロックの中で確かめる）
  var info = needsInfo(nk), s = info && info.s ? info.s : '';
  if (s === 'mb') return showMailBody(nk, info || {});                                // メールの本文（2026-12-26c）
  if (s === 'm') return showMailDone(nk, info || {});                                  // 対応が要るメール（2026-12-20h）
  if (s === 'b' && info.act === 'recheck' && info.tab) return showRecheck(nk, info);   // 残高の式の止まり（2026-12-20h）
  if (s === 'b' && info.rec && info.kind && (info.act === 'done' || (info.act === 'fill' && info.form && info.form.side))) {
    return showBankDone(nk, { title: info.t, detail: info.x, act: info.act, form: info.form, rec: info.rec, bankKind: info.kind,
      what: info.act === 'fill' ? bankFillWhat(info.form) : '確かめたものとして、銀行の SBI通知タブの対応を「済」にします。' });
  }
  setTitle('読み込んでいます');
  kShow('<p class="loading">読み込んでいます（数秒かかります）</p>');
  var q = { type: 'needsdone', format: 'json', k: nk };
  if (s) q.s = s;   // 探す場所（c カード通知・e EC注文・b 銀行）
  kApi(q).then(function (d) {
    if (!d.found) return needsNotFound();
    d.s = s;
    if (d.kind === 'bank') return showBankDone(nk, d);
    if (d.reg) return showRegister(nk, d);
    setTitle('登録しないで済にしますか');
    kShow(card({ title: d.title, detail: d.detail }, 'over', false) + '<p>' + kEsc(d.what) + '</p>' +
      '<button class="btn" id="go">登録しない（済にする）</button>' + backBtn() +
      '<p class="note">カードタブに入れる（レシート・メールから登録する）なら、ここでは押さない。やめるときはこの画面を閉じるだけでよい（何も書き換えていません）。</p>');
    document.getElementById('go').onclick = function () {
      jobStart({ k: nk, kind: 'skip', q: needsQ(nk, d, 'confirm'), t: d.title, x: d.detail });
      afterPress(d.title, d.detail);
    };
  }).catch(kError);
}
// カードの利用通知から登録する（日別支出 notify_reg.js。2026-12-19j 外食の店 → 2026-12-25a どの店でも）。d.reg.mode：
//   one＝ワンクリック（表の分類で［〇〇として登録］。［分類を変えて登録］で選ぶ画面へ）、pick＝分類を選んで登録、
//   new＝表に無い場所（登録名・扱い・分類を入れて表に足す。扱いがレシートでなければこの通知も入れる）
var REG_NOTE = '<p class="note">書く前に、カード・現金タブとレシートの案に同じ日・同じ金額の行が無いか確かめます（あれば何も書かない）。' +
  'レシートでも登録するなら、ここでは押さない。やめるときはこの画面を閉じるだけでよい（何も書き換えていません）。</p>';
function showRegister(nk, d) {
  if (d.reg.mode === 'pick' || d.reg.mode === 'new') return showRegForm(nk, d);
  setTitle('通知から登録しますか');
  kShow(card({ title: d.title, detail: d.detail }, 'over', false) + '<p>' + kEsc(d.reg.what) + '</p>' + branchBox(d.reg) + '<div id="err"></div>' +
    '<button class="btn" id="reg">' + kEsc(d.reg.btn) + '</button>' +
    '<button class="btn sub" id="change">分類・商品名・内容を変えて登録</button>' +
    '<button class="btn sub" id="skip">登録しない（済にする）</button>' + backBtn() + REG_NOTE);
  branchWire();
  document.getElementById('reg').onclick = function () {
    var q = {};
    if (d.reg.needBranch && !(q.branch = branchValue())) return regErr('利用先（支店）を選ぶか入れてください');
    regGo(nk, d, 'register', q);
  };
  document.getElementById('change').onclick = function () { showRegForm(nk, d); };
  document.getElementById('skip').onclick = function () { regGo(nk, d, 'confirm', {}); };
}
// 選ぶ・初めての店・ワンクリックを変えるときの画面
// 利用先（支店）を選ぶ欄（2026-12-25c。支店が決まらないときだけ。候補は回数の多い順で、一番多いものを選んでおく）
function branchBox(g) {
  if (!g.needBranch) return '';
  return '<label class="f">利用先（支店）<select id="branch">' +
    (g.branches || []).map(function (b, i) { return '<option' + (i === 0 ? ' selected' : '') + '>' + kEsc(b) + '</option>'; }).join('') +
    '<option value="__new">新しい支店を入れる</option></select></label>' +
    '<label class="f" id="branchNewBox" style="display:none">新しい支店の利用先（例：焼肉きんぐ 豊見城店）' +
    '<input id="branchNew" type="text" maxlength="40" autocomplete="off"></label>';
}
function branchWire() {
  var b = document.getElementById('branch');
  if (b) b.onchange = function () { document.getElementById('branchNewBox').style.display = b.value === '__new' ? '' : 'none'; };
}
function branchValue() {
  var b = document.getElementById('branch');
  if (!b) return '';
  return b.value === '__new' ? document.getElementById('branchNew').value.replace(/\s+/g, ' ').trim() : b.value;
}
function showRegForm(nk, d) {
  var g = d.reg, isNew = g.mode === 'new';
  setTitle(isNew ? '初めての店を登録' : '分類を選んで登録');
  var f = branchBox(g);
  if (isNew) {
    f += '<label class="f">英字の店名（通知の場所。そのままがおすすめ。支店の部分を消すと別の支店にも当たり、そのたびに利用先を選ぶ画面になる）<input id="key" type="text" maxlength="60" autocomplete="off" autocapitalize="characters" value="' + kEsc(g.place) + '"></label>' +
      '<label class="f">登録名（利用先。例：ピザーラ、サンエー うえばる団地店）<input id="shop" type="text" maxlength="40" autocomplete="off" value="' + kEsc(g.shop) + '"></label>' +
      '<div class="f">扱い（次からのこの店の通知）' +
      regRadio('one', 'ワンクリック', '次から確認の画面で1回押すだけで、今回の分類で入れる') +
      regRadio('pick', '選ぶ', '次からも毎回分類を選んで入れる') +
      regRadio('receipt', 'レシート', 'ボタンを出さない。レシート・メールで品目ごとに登録する店（今回も登録しない）') + '</div>';
  }
  f += '<div id="catbox"><label class="f">大分類<select id="cat1"><option value="">選んでください</option>' +
    (g.cats || []).map(function (c) { return '<option' + (c.c1 === g.cat1 ? ' selected' : '') + '>' + kEsc(c.c1) + '</option>'; }).join('') +
    '</select></label><label class="f">小分類<select id="cat2"></select></label>' +
    '<label class="f">商品名（空なら登録名）<input id="name" type="text" maxlength="60" autocomplete="off"></label>' +
    '<label class="f">内容（カードタブの備考。例：風花クリスマス）<input id="note" type="text" maxlength="100" autocomplete="off"></label></div>';
  var what = g.mode === 'one' ? '今回だけ、選んだ分類・商品名・内容で明細タブとカードタブに1行ずつ入れます（表の「' + g.cat1 + '／' + g.cat2 + '」は変えません）。' : g.what;
  kShow(card({ title: d.title, detail: d.detail }, 'over', false) + '<p>' + kEsc(what) + '</p>' + f + '<div id="err"></div>' +
    '<button class="btn" id="reg">登録する</button>' +
    '<button class="btn sub" id="skip">登録しない（済にする）</button>' + backBtn() + REG_NOTE);
  branchWire();
  var c1 = document.getElementById('cat1'), c2 = document.getElementById('cat2');
  function fill2() {
    var hit = null;
    (g.cats || []).forEach(function (c) { if (c.c1 === c1.value) hit = c; });
    var list = hit ? hit.c2 : [];
    c2.innerHTML = (list.length === 1 ? '' : '<option value="">選んでください</option>') +
      list.map(function (x) { return '<option' + (x === g.cat2 && c1.value === g.cat1 ? ' selected' : '') + '>' + kEsc(x) + '</option>'; }).join('');
  }
  c1.onchange = fill2; fill2();
  function mode() { var m = document.querySelector('input[name=mode]:checked'); return m ? m.value : ''; }
  if (isNew) {
    Array.prototype.forEach.call(document.querySelectorAll('input[name=mode]'), function (el) {
      el.onchange = function () {
        var rc = mode() === 'receipt';
        document.getElementById('catbox').style.display = rc ? 'none' : '';
        document.getElementById('reg').textContent = rc ? 'この店を表に足す（今回は登録しない）' : '登録する';
      };
    });
  }
  document.getElementById('reg').onclick = function () {
    var q = {}, m = isNew ? mode() : '';
    if (isNew) {
      q.shop = document.getElementById('shop').value.trim(); q.mode = m;
      q.key = document.getElementById('key').value.replace(/\s+/g, ' ').trim().toUpperCase();
      var pl = String(g.place).toUpperCase();   // 場所の全部なら2文字以下でもよい（2026-12-26f）
      if (q.key !== pl && (q.key.length < 3 || pl.indexOf(q.key) < 0)) return regErr('英字の店名は、通知の場所「' + g.place + '」の一部（3文字以上）にしてください');
      if (!q.shop) return regErr('登録名を入れてください');
      if (!m) return regErr('扱い（ワンクリック・選ぶ・レシート）を選んでください');
    }
    if (g.needBranch && !(q.branch = branchValue())) return regErr('利用先（支店）を選ぶか入れてください');
    if (m !== 'receipt') {
      q.cat1 = c1.value; q.cat2 = c2.value;
      if (!q.cat1 || !q.cat2) return regErr('大分類と小分類を選んでください');
      q.name = document.getElementById('name').value.trim(); q.note = document.getElementById('note').value.trim();
    }
    regGo(nk, d, 'register', q);
  };
  document.getElementById('skip').onclick = function () { regGo(nk, d, 'confirm', {}); };
}
function regRadio(v, label, note) {
  return '<label class="r"><input type="radio" name="mode" value="' + v + '"><b>' + kEsc(label) + '</b><span>' + kEsc(note) + '</span></label>';
}
function regErr(msg) { document.getElementById('err').innerHTML = '<div class="warn">' + kEsc(msg) + '</div>'; }
// 登録・済にするを裏で送る。書けなかったら上に理由を出し、［入力を直す］で入れた内容のまま開ける（2026-12-26g）
function regGo(nk, d, action, extra) {
  var q = needsQ(nk, d, action);
  Object.keys(extra).forEach(function (k) { q[k] = extra[k]; });
  jobStart({ k: nk, kind: action !== 'register' ? 'skip' : extra.mode === 'receipt' ? 'shop' : 'reg', q: q, t: d.title, x: d.detail, d: d });
  afterPress(d.title, d.detail);
}
// 対応が要るメールの［済にする］（呼ばずに出す。書くときにサーバーが鍵で照らす）
function showMailDone(nk, info) {
  setTitle('このメールを済にしますか');
  kShow(card({ title: info.t, detail: info.x }, 'over', false) + '<p>対応が済んだものとして要対応から外します（メールそのものは変えません）。</p>' +
    '<div id="err"></div><button class="btn" id="go">済にする</button>' +
    '<button class="btn sub" id="bodybtn">本文を見る</button><div id="mailbody"></div>' + backBtn() +
    '<p class="note">やめるときはこの画面を閉じるだけでよい（何も書き換えていません）。</p>');
  document.getElementById('bodybtn').onclick = function () {
    this.style.display = 'none';
    mailBodyLoad({ type: 'needsdone', format: 'json', action: 'body', k: nk, s: 'm' });
  };
  document.getElementById('go').onclick = function () {
    jobStart({ k: nk, kind: 'mail', q: { type: 'needsdone', format: 'json', action: 'confirm', k: nk, s: 'm' }, t: info.t, x: info.x });
    afterPress(info.t, info.x);
  };
}
// メールの本文（文字だけ）を出す（2026-12-26c ユーザー：Gmail で開くは PC〔Thunderbird〕・スマホでうまくいかない）
function showMailBody(nk, info) {
  setTitle('メールの本文');
  kShow(card({ title: info.t, detail: info.x }, 'over', false) + '<div id="mailbody"></div>' + backBtn());
  mailBodyLoad({ type: 'needsdone', format: 'json', action: 'body', k: nk, s: 'mb', id: info.id || '' });
}
function mailBodyLoad(q) {
  var box = document.getElementById('mailbody');
  box.innerHTML = '<p class="note">本文を読んでいます…</p>';
  kApi(q).then(function (r) {
    if (!r.found) { box.innerHTML = '<div class="warn">メールが見つかりません（消したか、もう要対応ではありません）。</div>'; return; }
    var text = kEsc(r.body).replace(/https?:\/\/[^\s<>"']+/g, function (u) {
      var raw = u.replace(/&amp;/g, '&'), host = (raw.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || 'リンク';
      return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + kEsc(host) + ' のリンク</a>';
    });
    box.innerHTML = '<div class="mailhead">' + kEsc(r.date) + '　' + kEsc(r.from) + '<br><b>' + kEsc(r.subject) + '</b></div>' +
      '<div class="mailbody">' + text + '</div>' + (r.cut ? '<p class="note">長いので最初の12,000字だけ出しています。</p>' : '');
  }).catch(function (err) {
    box.innerHTML = '<div class="warn">' + kEsc(err && err.message ? err.message : err) + '</div>';
  });
}
// 残高の式の止まりの［確かめ直す］：そのタブの止まりだけ見直す（シートは変えない）
function showRecheck(nk, info) {
  setTitle('残高の式を確かめ直しますか');
  kShow(card({ title: info.t, detail: info.x }, 'over', false) +
    '<p>' + kEsc(info.tab) + ' タブの今の状態で、残高の式の止まりを見直します。シートは変えません（式を写すのは毎日1時）。' +
    '直っていれば、この要対応は済になります。</p><div id="err"></div><button class="btn" id="go">確かめ直す</button>' + backBtn());
  document.getElementById('go').onclick = function () {
    var btn = this; btn.disabled = true; btn.textContent = '確かめています…';
    kApi({ type: 'needsdone', format: 'json', action: 'confirm', k: nk, s: 'b', act: 'recheck', tab: info.tab }).then(function (r) {
      var left = r.problems || [];
      if (!left.length) dropLastNeed(nk);
      setTitle(left.length ? 'まだ止まっています' : '直っていました');
      kShow(card({ title: info.t, detail: info.x }, 'over', false) +
        (left.length ? '<div class="warn">まだ止まっています：<br>' + left.map(kEsc).join('<br>') + '</div>'
                     : '<div class="ok">止まりはありませんでした。要対応を済にしました（' + (r.solved || 0) + '件）。</div>') + backBtn());
    }).catch(function (err) {
      btn.disabled = false; btn.textContent = '確かめ直す';
      document.getElementById('err').innerHTML = '<div class="warn">' + kEsc(err && err.message ? err.message : err) + '</div>';
    });
  };
}
// needsdone の書く呼び出し（探す場所 s を付ける）
function needsQ(nk, d, action) {
  var q = { type: 'needsdone', format: 'json', action: action, k: nk };
  if (d && d.s) q.s = d.s;
  return q;
}
function bankFillWhat(f) {
  return f.sheet + ' タブ ' + f.date + ' の「' + f.placeholder + '」の行に、摘要と' + f.side + 'の金額を書きます' +
    '（通帳・アプリの入出金明細で確かめた値）。書くと SBI通知の要対応は自動で済になります。';
}
function needsNotFound() {
  setTitle('見つかりません');
  kShow('<p>もう要対応ではないようです（登録済み・済になった、または行が消えた）。一覧で確かめてください。</p>' + backBtn());
}
function notFound() {
  setTitle('見つかりません');
  kShow('<p>もう済になっているか、行が書き換わった・消えたようです。一覧で確かめてください。</p>' + backBtn());
}
function backBtn() { return listKey ? '<button class="btn sub" onclick="showList()">TODO の一覧へ</button>' : ''; }

document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('button[data-d]');
  if (b) return showDone(b.getAttribute('data-d'));
  var n = e.target.closest && e.target.closest('button[data-n]');
  if (n) showNeedsDone(n.getAttribute('data-n'));
});

jobsInit();
if (h.d) showDone(h.d); else if (h.n) showNeedsDone(h.n); else showList();

// 銀行 SBI通知の要対応（2026-12-19g）：done＝確かめた（済にする）、fill＝仮の摘要の行に摘要と金額を書く。書くのは銀行の Web アプリ
function showBankDone(nk, d) {
  var fill = d.act === 'fill' && d.form;
  setTitle(fill ? '摘要と金額を書く' : '確かめたら済にする');
  var f = '';
  if (fill) {
    f = '<label class="f">摘要（例：○○ より振込、ATM 現金の引き出し）<input id="desc" type="text" maxlength="100" autocomplete="off"></label>' +
        '<label class="f">' + kEsc(d.form.side) + 'の金額（円）<input id="amount" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off"></label>';
  }
  kShow(card({ title: d.title, detail: d.detail }, 'over', false) + '<p>' + kEsc(d.what) + '</p>' + f +
    '<div id="err"></div><button class="btn" id="go">' + (fill ? '書く' : '確かめた（済にする）') + '</button>' + backBtn() +
    '<p class="note">' + (fill ? '書く前に、もう一度シートの行を照らします（変わっていれば何も書かない）。' : '') +
    'やめるときはこの画面を閉じるだけでよい（何も書き換えていません）。</p>');
  // ATM の明細票から作ったリンク（レシート登録\atm_slip.py。#n=…&a=金額。2026-12-19j）：金額を入れておく。摘要は手で（ユーザー決定）
  if (fill && h.n === nk && /^\d{1,9}$/.test(h.a || '')) {
    document.getElementById('amount').value = Number(h.a).toLocaleString();
    document.getElementById('err').innerHTML = '<div class="ok">金額は ATM の明細票から入れました（残高も確かめ済み）。摘要を入れて［書く］。</div>';
  }
  document.getElementById('go').onclick = function () {
    var q = { type: 'needsdone', format: 'json', action: 'confirm', k: nk };
    if (d.rec && d.bankKind) { q.s = 'b'; q.rec = d.rec; q.kind = d.bankKind; q.act = d.act; }   // 2026-12-20c
    if (fill && d.form.side) q.side = d.form.side;
    if (fill) {
      q.desc = document.getElementById('desc').value.trim();
      // 全角の数字（スマホの日本語入力）は半角に（2026-12-19i）
      q.amount = document.getElementById('amount').value.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
        .replace(/[,，\s円]/g, '');
      if (!q.desc || !/^[0-9]+$/.test(q.amount) || Number(q.amount) <= 0) {
        document.getElementById('err').innerHTML = '<div class="warn">摘要と金額（1以上の数字）を入れてください</div>';
        return;
      }
    }
    jobStart({ k: nk, kind: fill ? 'bankfill' : 'bankdone', q: q, t: d.title, x: d.detail, d: d });
    afterPress(d.title, d.detail);
  };
}
