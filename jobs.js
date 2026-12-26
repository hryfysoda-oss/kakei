// 押したら待たせない（2026-12-26g ユーザー）：登録・済にする・銀行の書く・レシートの取り込みを裏で送り、画面はすぐ次へ進める。
// ・送る前に、押した内容をこの端末（localStorage）に控える。控えは終わったら消す
// ・サーバーが理由を付けて断ったら、上に赤く出す（［もう一度］［入力を直す］［閉じる］）
// ・返事が来ない・画面を閉じたときは、書けたかをサーバーに聞いて決める（読むだけ。まだなら少し待って聞き直す）。決めつけて書き直さない
// ・画面を閉じても、送った分は Apps Script が最後まで動く（本番の記録で確かめた。2026-12-26）
var JOBS_NAME = 'kakei_jobs';
var kJobs = { list: [], onEnd: null, onUndo: null, onEdit: null };
var JOB_BUSY = { todo: '済にしています', skip: '済にしています', mail: '済にしています', bankdone: '済にしています', reg: '登録しています', shop: '店を表に足しています',
  bankfill: '銀行シートに書いています', receipt: 'レシートを取り込んでいます' };
var JOB_WAIT = { receipt: 240000 };   // 返事が無いとき、これだけ待っても書けていなければ「できていない」と出す（ほかは 90秒）

function jobsRead_() { try { return JSON.parse(localStorage.getItem(JOBS_NAME) || '[]') || []; } catch (e) { return []; } }
function jobsWrite_(a) { try { localStorage.setItem(JOBS_NAME, JSON.stringify(a)); } catch (e) {} }
function jobSave_(j) {   // 終わったものは控えから消す。別のタブの控えは残す
  var a = jobsRead_().filter(function (x) { return x.id !== j.id; });
  if (j.s === 'run' || j.s === 'ng') a.push({ id: j.id, k: j.k, kind: j.kind, q: j.q, t: j.t, x: j.x, d: j.d, at: j.at, s: j.s, msg: j.msg, unknown: j.unknown, noRetry: j.noRetry });
  jobsWrite_(a);
}
function jobByKey(k, s) { return kJobs.list.filter(function (j) { return j.k === k && (!s || j.s === s); })[0] || null; }
// 一覧に出さない行：裏で書いている最中と、書き終わったもの（届いた一覧が書く前のものでも、もう一度押せないように）
function jobHides(k) { return !!k && kJobs.list.some(function (j) { return j.k === k && (j.s === 'run' || j.s === 'ok'); }); }

function jobStart(o) {   // o：k 鍵・kind・q 送るもの・t x 画面に出す行・d 入力の画面を出し直すためのもの
  if (jobByKey(o.k, 'run')) return;   // 二重に押しても1回だけ
  kJobs.list.filter(function (j) { return j.k === o.k; }).forEach(jobDrop_);
  var j = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), k: o.k, kind: o.kind, q: o.q, t: o.t, x: o.x, d: o.d };
  kJobs.list.push(j);
  jobSend_(j);
}
function jobDrop_(j) { j.s = 'gone'; jobSave_(j); kJobs.list = kJobs.list.filter(function (x) { return x !== j; }); }
function jobWait_(j) { return JOB_WAIT[j.kind] || 90000; }
function jobSend_(j) {
  j.s = 'run'; j.at = Date.now(); j.msg = ''; j.unknown = false; j.noRetry = false;
  jobSave_(j); jobsDraw();
  setTimeout(function () { if (j.s === 'run') jobCheck_(j); }, jobWait_(j));
  kApi(j.q, true).then(function (r) { if (j.s !== 'ok') jobResult_(j, r); }, function (err) {
    if (j.s !== 'run') return;
    if (err && err.server) return jobEnd_(j, 'ng', err.message);
    setTimeout(function () { jobCheck_(j); }, 3000);   // 通信が切れただけなら、書けているかもしれない
  });
}
function jobResult_(j, r) {
  if (j.kind === 'receipt') {
    if (!r.found) return jobEnd_(j, 'none', 'この案はもうありません（取り込み済みか、新しい案に置き換わった）。', r);
    if (r.title === '取り込みました') return jobEnd_(j, 'ok', 'レシートを取り込みました。', r);
    j.noRetry = r.title !== 'ほかの取り込みの最中です';
    return jobEnd_(j, 'ng', r.title + (j.noRetry ? '。PC の Claude に「レシートの確認待ちを進めて」と伝えてください' : ''), r);
  }
  if (!r.found) return jobEnd_(j, 'none', j.kind === 'todo' ? 'もう済になっているか、行が書き換わった・消えたようです。一覧で確かめてください。'
    : 'もう要対応ではないようです（登録済み・済になった、または行が消えた）。一覧で確かめてください。', r);
  jobEnd_(j, 'ok', jobText_(j, r), r);
}
function jobEnd_(j, s, msg, r) {
  j.s = s; j.msg = msg; j.checking = false; j.r = r || null;
  if (s === 'ok') kJobs.list.filter(function (x) { return x.s === 'ok' && !x.closed; }).slice(0, -3).forEach(function (x) { x.closed = true; });   // できた表示は新しい3件まで
  jobSave_(j); jobsDraw();
  if (kJobs.onEnd) kJobs.onEnd(j);
}
// 書けたか（読むだけ）。書けていれば鍵の行はもう見つからない（毎月の行・灯油は doneNow）。again＝まだなら送り直す（［もう一度］のとき）
function jobCheck_(j, again) {
  if (j.checking || j.s === 'ok') return;
  j.checking = true; j.tries = 0;
  var q = {};
  ['type', 'format', 'k', 's', 'rec', 'kind', 'act'].forEach(function (n) { if (j.q[n] !== undefined) q[n] = j.q[n]; });
  (function ask() {
    kApi(q).then(function (r) {
      if (!j.checking) return;   // 聞いている間に返事が届いた
      if (!r.found || r.doneNow) {
        return j.kind === 'receipt' ? jobEnd_(j, 'none', '前に押した取り込みの案は、もうありません（取り込みが終わったか、新しい案に置き換わった）。結果は「家計：レシートを取り込みました」のメールで確かめてください。')
          : jobEnd_(j, 'ok', (j.kind === 'todo' ? '済になっています' : j.kind === 'reg' ? '登録が終わっています（もう要対応にありません）' : '書き終わっています（もう要対応にありません）') + '。返事が届かなかったので、サーバーに確かめました。', { checked: true });
      }
      if (again) { j.checking = false; return jobSend_(j); }
      if (Date.now() - j.at < jobWait_(j)) return setTimeout(ask, 6000);
      j.unknown = true;
      jobEnd_(j, 'ng', 'まだ書けていません（通信が切れたか、途中で止まりました）');
    }, function (err) {
      if (!j.checking) return;
      if (++j.tries < 4) return setTimeout(ask, 5000);
      j.unknown = true;
      jobEnd_(j, 'ng', '書けたか確かめられませんでした（' + (err && err.message ? err.message : err) + '）。［もう一度］は、書けていないときだけ書き直します');
    });
  })();
}
// 書けたときの文（前に確認の画面で出していたものと同じ）
function jobText_(j, r) {
  if (j.kind === 'todo') return r.kind === 'monthly' ? '今月分を済にしました（TODO.txt は書き換えていません。来月また出ます）。'
    : r.kind === 'yearly' ? '今年の分を済にしました（TODO.txt は書き換えていません。来年また出ます）。'   // 毎年の行（2026-12-21a）
    : r.kind === 'kerosene' ? (r.until ? Number(r.until.slice(5, 7)) + '/' + Number(r.until.slice(8)) + ' まで' : '3日間') + 'は出しません。灯油を買って領収証を登録すると、次の目安に変わります。'
    : 'TODO.txt の行頭に「済」を付けました。明日の朝のメールからは消えます。';   // 2026-12-20g
  if (j.kind === 'mail') return '要対応から外しました。明日の朝のメールからも消えます。';
  if (j.kind === 'skip') return (r.kind === 'ec' ? 'EC注文タブのカード' : 'カード通知タブの対応') + 'を「済」にしました。明日の朝のメールからは消えます。';
  if (j.kind === 'bankdone') return '銀行の SBI通知タブの対応を「済」にしました。明日の朝のメールからは消えます。';
  if (j.kind === 'bankfill') return j.d.form.sheet + ' タブ ' + j.d.form.date + ' の行に「' + r.wrote.desc + '」' + r.wrote.side + ' ' +
    Number(r.wrote.amount).toLocaleString() + '円 を書きました。SBI通知の対応は「' + (r.wrote.state || '') + '」です。';
  if (!r.registered) return '「通知で登録する店」タブに「' + j.q.shop + '」（英字 ' + r.key + '）をレシートの店として足しました。この店の通知にはもうボタンを出しません（レシート・メールで登録してください）。';
  if (r.already) return '前に押した分で、明細タブとカードタブにもう入っていました（' + r.wrote.cat1 + '／' + r.wrote.cat2 + '・利用先「' + r.wrote.shop + '」）。通知を「登録済み」にしました（二重には入れていません）。';
  return (r.shopAdded ? '「通知で登録する店」タブに「' + r.wrote.shop + '」（英字 ' + r.key + '）を足し、' : '') +
    '明細タブとカードタブに1行ずつ入れました（' + r.wrote.cat1 + '／' + r.wrote.cat2 + '・商品名「' + r.wrote.name + '」' +
    (r.wrote.note ? '・内容「' + r.wrote.note + '」' : '') + '）。取り消すときは PC の Claude に（取込と同じ「直前の1回を取り消す」）。';
}
function jobsDraw() {
  var el = document.getElementById('jobs');
  if (!el) { el = document.createElement('div'); el.id = 'jobs'; var m = document.getElementById('main'); m.parentNode.insertBefore(el, m); }
  var b = function (act, j, label) { return '<button data-job="' + j.id + '" data-act="' + act + '">' + label + '</button>'; };
  var order = { ng: 0, none: 1, run: 2, ok: 3 };
  el.innerHTML = kJobs.list.filter(function (j) { return !j.closed; }).sort(function (a, c) { return order[a.s] - order[c.s]; }).map(function (j) {
    var name = '<b>' + kEsc(j.t || '') + '</b>';
    if (j.s === 'run') return '<div class="loading">' + (JOB_BUSY[j.kind] || '書いています') + '：' + kEsc(j.t || '') + '</div>';
    if (j.s === 'ng') return '<div class="warn job">できていません：' + name + '<br>' + kEsc(j.msg) + '<div>' + (j.noRetry ? '' : b('again', j, 'もう一度')) +
      (kJobs.onEdit && j.d && (j.kind === 'reg' || j.kind === 'shop' || j.kind === 'bankfill') ? b('edit', j, '入力を直す') : '') + b('close', j, '閉じる') + '</div></div>';
    return '<div class="' + (j.s === 'ok' ? 'ok' : 'warn') + ' job">' + name + '<br><span>' + kEsc(j.msg) + '</span><div>' +
      (j.s === 'ok' && j.kind === 'todo' && kJobs.onUndo ? b('undo', j, '取り消す（押し間違えたとき）') : '') + b('close', j, '閉じる') + '</div></div>';
  }).join('');
}
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('button[data-job]');
  if (!b) return;
  var j = kJobs.list.filter(function (x) { return x.id === b.getAttribute('data-job'); })[0], act = b.getAttribute('data-act');
  if (!j) return;
  if (act === 'again') {
    if (!j.unknown) return jobSend_(j);
    j.s = 'run'; jobSave_(j); jobsDraw(); jobCheck_(j, true);
  } else if (act === 'edit') kJobs.onEdit(j);
  else if (act === 'undo') kJobs.onUndo(j, b);
  else { if (j.s === 'ok') { j.closed = true; jobsDraw(); } else { jobDrop_(j); jobsDraw(); } }
});
// スマホで画面を戻したとき、返事が途切れていれば確かめる
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') kJobs.list.forEach(function (j) { if (j.s === 'run' && Date.now() - j.at > 30000) jobCheck_(j); });
});
// 開いたとき：前に閉じた時点で終わっていなかったものを確かめる
function jobsInit() {
  kJobs.list = jobsRead_();
  if (kJobs.list.length) jobsDraw();
  kJobs.list.forEach(function (j) { if (j.s === 'run') jobCheck_(j); });
}
