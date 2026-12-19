// TODO の一覧・済にする（データは日別支出の type=todolist・type=tododone&format=json）。
// 一覧の鍵 k はメールのリンク（#k=…）で受け取り、この端末に覚える。#d=… は「済にする」の行の鍵（その1行だけ済にできる）。
var LIST_KEY_NAME = 'kakei_todo_k';
var h = kHash();
if (h.k) localStorage.setItem(LIST_KEY_NAME, h.k);
var listKey = localStorage.getItem(LIST_KEY_NAME) || '';

function setTitle(t) { document.getElementById('h').textContent = t; document.title = t; }

function card(it, cls, withBtn) {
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
  kShow('<p class="loading">読み込んでいます…</p>');
  kApi({ type: 'todolist', k: listKey }).then(function (d) {
    var out = [];
    (d.notes || []).forEach(function (n) { out.push('<div class="warn">' + kEsc(n) + '</div>'); });
    function sec(title, arr, cls) {
      if (!arr.length) return;
      out.push('<div class="sec">■ ' + kEsc(title) + ' ' + arr.length + '件</div>');
      arr.forEach(function (it) { out.push(card(it, cls, true)); });
    }
    sec('期限切れ', d.over, 'over');
    var needs = d.needs || [];   // 要対応（各タブ・置き場所。シートを開くボタン。2026-12-19b）
    if (needs.length) {
      out.push('<div class="sec">■ 要対応 ' + needs.length + '件</div>');
      needs.forEach(function (x) {
        out.push('<div class="card over"><div class="t">' + kEsc(x.title) + '</div>' +
          (x.detail ? '<div class="d">' + kEsc(x.detail) + '</div>' : '') +
          (x.url ? '<a class="btn sub" href="' + kEsc(x.url) + '" target="_blank" rel="noopener">' + kEsc(x.urlText) + '</a>' : '') + '</div>');
      });
    }
    sec('今日', d.today, 'today');
    sec('期間中', d.active, 'active');
    if (!d.over.length && !needs.length && !d.today.length && !d.active.length) out.push('<div class="ok">今日・期間中・要対応のものはありません</div>');
    if (d.later.length) {
      var n = d.later.reduce(function (s, g) { return s + g.items.length; }, 0);
      out.push('<div class="sec">■ これから ' + n + '件</div>');
      d.later.forEach(function (g, i) {   // 近い2か月は開いておく
        out.push('<details' + (i < 2 ? ' open' : '') + '><summary>' + kEsc(g.label) + '（' + g.items.length + '件）</summary>' +
          g.items.map(function (it) { return card(it, 'later', true); }).join('') + '</details>');
      });
    }
    if (d.monthly.length) {
      out.push('<details><summary>毎月・隔月のもの（' + d.monthly.length + '件）</summary>' +
        d.monthly.map(function (it) { return card(it, 'monthly', false); }).join('') + '</details>');
    }
    if (d.done.length) {
      out.push('<details><summary>済んだもの（' + d.done.length + '件）</summary>' +
        d.done.map(function (t) { return '<div class="done">' + kEsc(t) + '</div>'; }).join('') + '</details>');
    }
    out.push('<button class="btn sub" onclick="showList()">読み込み直す</button>');
    out.push('<p class="note">' + kEsc(d.at) + ' の TODO.txt。書き足し・直しは TODO.txt で（<a href="' + kEsc(d.txtUrl) +
      '" target="_blank" rel="noopener">TODO.txt を開く</a>）。</p>');
    kShow(out.join(''));
  }).catch(kError);
}

// 済にする：まず行を見せて確かめる（開いただけでは書き換えない）→ ボタンで書き換える
function showDone(dk) {
  setTitle('この TODO を済にしますか');
  kShow('<p class="loading">読み込んでいます…</p>');
  kApi({ type: 'tododone', format: 'json', k: dk }).then(function (d) {
    if (!d.found) return notFound();
    kShow(card(d, 'active', false) + '<button class="btn" id="go">済にする</button>' + backBtn() +
      '<p class="note">やめるときは「TODO の一覧へ」を押すか、この画面を閉じるだけでよい（何も書き換えていません）。</p>');
    document.getElementById('go').onclick = function () {
      this.disabled = true; this.textContent = '書き換えています…';
      kApi({ type: 'tododone', format: 'json', action: 'confirm', k: dk }).then(function (r) {
        if (!r.found) return notFound();
        setTitle('済にしました');
        kShow(card(r, 'active', false) + '<div class="ok">TODO.txt の行頭に「済」を付けました。明日の朝のメールからは消えます。</div>' + backBtn());
      }).catch(kError);
    };
  }).catch(kError);
}
function notFound() {
  setTitle('見つかりません');
  kShow('<p>もう済になっているか、行が書き換わった・消えたようです。一覧で確かめてください。</p>' + backBtn());
}
function backBtn() { return listKey ? '<button class="btn sub" onclick="showList()">TODO の一覧へ</button>' : ''; }

document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('button[data-d]');
  if (b) showDone(b.getAttribute('data-d'));
});

if (h.d) showDone(h.d); else showList();
