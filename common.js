// 家計の画面の共通の部品（TODO・レシート）
function kEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// # の後ろ（#k=…&d=…）を読む。読んだら URL から消す（ブックマーク・履歴に鍵を残さない）
function kHash() {
  var out = {};
  String(location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
    var i = kv.indexOf('=');
    if (i > 0) out[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
  });
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  return out;
}

// Apps Script の JSON を GET で取る（事前確認が起きない形。ページを開いただけでは書き換えない＝書くのは action=confirm だけ）
function kApi(params) {
  var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  return fetch(KAKEI_API + '?' + q, { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('通信の失敗（' + r.status + '）');
    // JSON でない応答（Apps Script の時間切れ・エラーの画面）は理由が分かる文に（2026-12-19h）
    return r.json().catch(function () { throw new Error('応答が読めません（Apps Script が時間切れか、エラーの画面を返しました）。少し待ってもう一度'); });
  }).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && d.error) || '応答が読めません');
    return d;
  });
}

function kShow(html) { document.getElementById('main').innerHTML = html; window.scrollTo(0, 0); }
function kError(err) {
  kShow('<div class="warn">' + kEsc(err && err.message ? err.message : err) + '</div>' +
    '<button class="btn sub" onclick="location.reload()">もう一度読み込む</button>');
}
