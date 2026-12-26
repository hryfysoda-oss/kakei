// レシートの案のメールの［取り込む］（データは日別支出の type=receiptok&format=json）。
// 鍵 k はメールのリンク（#k=…）で受け取る（確認待ち.json の署名。その案だけ取り込める）。開いただけでは取り込まない。
var h = kHash();
var PC = '<p>PC の Claude に「レシートの確認待ちを進めて」と伝えてください（何も書き換えていません）。</p>';

function setTitle(t) { document.getElementById('h').textContent = t; document.title = t; }

// 裏で取り込む（../jobs.js。2026-12-26g）。結果はこの画面の上と、メール「家計：レシートを取り込みました」で分かる
function busy() {
  setTitle('取り込んでいます');
  kShow('<p>裏で取り込んでいます（20秒〜1分ほど）。終わるとここに結果が出ます。</p>' +
    '<p class="note">この画面は閉じてもよい（取り込みは続き、結果はメールでも届きます）。</p>');
}
kJobs.onEnd = function (j) {
  if (j.k !== h.k) return;
  if (!j.r || !j.r.title) { setTitle(j.s === 'ng' ? 'できていません' : '終わっています'); return kShow('<p>上の内容を確かめてください。</p>'); }
  setTitle(j.r.title);
  kShow('<div class="card">' + j.r.html + '</div>');   // html は Apps Script 側でエスケープ済み（receipt_ok.js roRun_）
};
function show() {
  if (h.k && jobByKey(h.k, 'run')) return busy();
  if (!h.k) { setTitle('リンクが正しくありません'); kShow('<p>メールの［取り込む］から開いてください。</p>'); return; }
  kApi({ type: 'receiptok', format: 'json', k: h.k }).then(function (d) {
    if (!d.found) { setTitle('見つかりません'); kShow('<p>もう取り込んだか、新しい案に置き換わったようです。</p>'); return; }
    if (d.bad.length) {
      setTitle('このままでは取り込めません');
      kShow('<div class="warn">' + d.bad.map(kEsc).join('<br>') + '</div>' + PC);
      return;
    }
    setTitle('この内容で取り込みますか');
    var out = [];
    d.csv.forEach(function (c) {
      out.push('<div class="sec">■ ' + kEsc(c.label) + '（' + c.rows.length + '行・' + c.sum.toLocaleString() + '円）</div>' +
        '<div class="card"><table class="rows">' + c.rows.map(function (r) {
          return '<tr><td>' + kEsc(r.date) + '</td><td>' + kEsc(r.name) + '<div class="c">' + kEsc(r.shop) + '・' + kEsc(r.cat) + '</div></td>' +
            '<td class="n">' + Number(r.amount).toLocaleString() + '</td></tr>';
        }).join('') + '</table></div>');
    });
    out.push('<p class="note">レシート ' + d.receipts + '件を取り込んだ後 BAK へ移します。</p>');
    out.push('<button class="btn" id="go">取り込む</button>');
    out.push('<p class="note">やめるときは、この画面を閉じるだけでよい（何も書き換えていません）。</p>');
    kShow(out.join(''));
    document.getElementById('go').onclick = function () {
      jobStart({ k: h.k, kind: 'receipt', q: { type: 'receiptok', format: 'json', action: 'confirm', k: h.k }, t: 'レシート ' + d.receipts + '件' });
      busy();
    };
  }).catch(kError);
}
jobsInit();
show();
