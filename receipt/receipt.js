// レシートの案のメールの［取り込む］（データは日別支出の type=receiptok&format=json）。
// 鍵 k はメールのリンク（#k=…）で受け取る（確認待ち.json の署名。その案だけ取り込める）。開いただけでは取り込まない。
var h = kHash();
var PC = '<p>PC の Claude に「レシートの確認待ちを進めて」と伝えてください（何も書き換えていません）。</p>';

function setTitle(t) { document.getElementById('h').textContent = t; document.title = t; }

function show() {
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
      this.disabled = true; this.textContent = '取り込んでいます…（1分ほど）';
      kApi({ type: 'receiptok', format: 'json', action: 'confirm', k: h.k }).then(function (r) {
        setTitle(r.found ? r.title : '見つかりません');
        // html は Apps Script 側でエスケープ済み（receipt_ok.js roRun_）
        kShow(r.found ? '<div class="card">' + r.html + '</div>' : '<p>もう取り込んだようです。</p>');
      }).catch(kError);
    };
  }).catch(kError);
}
show();
