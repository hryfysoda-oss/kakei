家計の画面（GitHub Pages：https://hryfysoda-oss.github.io/kakei/。公開のリポジトリ hryfysoda-oss/kakei）
================================================================
・中身：todo/（TODO の一覧・済にする・要対応の対応）、receipt/（レシートの案の［取り込む］）、共通の style.css・common.js・jobs.js（書き込みを裏で送る）・config.js。
・データは日別支出の Apps Script（gas\日別支出\）が JSON で返す。ここに TODO の中身・鍵・token を置かない（公開される）。
・仕様は ツール\家計\仕様書.txt「■ 家計の画面」。このファイル（README.txt）も公開される。

■ 直したとき（GitHub Pages へ送る。RSS リーダーと同じやり方）
  送る前に PC で試す（Apps Script の部分を模擬にした小さなサーバーで画面を開く。スマホの幅でも見る）。
  config.js の KAKEI_WEB_VERSION を上げてから（bash）：
    W="<ツール>/家計/kakei-web"; G="$LOCALAPPDATA/kakei-web-git"
    git --git-dir="$G" --work-tree="$W" add -A && git --git-dir="$G" --work-tree="$W" commit -m "…" && git --git-dir="$G" push
  1〜2分で公開に反映。gh は普段 iakum を使う（切り替えない）。この git だけ hryfysoda-oss の token を gh から取って送る
  （git の管理フォルダの config に credential.https://github.com.helper を入れてある。名前は hryfysoda-oss・noreply のアドレス）。
・別の PC では：gh auth login で hryfysoda-oss も足し（gh auth switch -u iakum で戻す）、
  git clone https://github.com/hryfysoda-oss/kakei --separate-git-dir="$LOCALAPPDATA/kakei-web-git" で作り直し、
  core.worktree をこのフォルダにし、ドライブ側にできた .git のファイルは消す。helper は ツール\その他\RSSリーダー\仕様書.txt と同じ2行。
