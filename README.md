# 通知リーダー

長文をストックし、Androidの通知エリアに約300文字ずつ表示して読むPWA。

## 設置
HTTPSで配信できる場所に、このフォルダの中身をそのまま置く（GitHub Pages / Cloudflare Pages / Netlify など）。
Service Workerと通知はHTTPSでのみ動作する。

GitHub Pages の例:
1. 新しいリポジトリを作り、このフォルダのファイルをすべてアップロード
2. Settings → Pages → Branch: main / (root) → Save
3. `https://<ユーザー名>.github.io/<リポジトリ名>/` をAndroidのChromeで開く

## Androidでの使い方
1. Chromeで開き、メニュー →「ホーム画面に追加（インストール）」
2. アプリを起動し「通知を許可」
3. ＋追加 で本文を貼り付け（または他アプリの「共有」→ 通知リーダー）
4. 「通知で読む」→ 通知を下に引いて展開すると全文が見える

## 通知の操作
- ◀ 前へ / 次へ ▶ : 表示単位を移動（位置は自動保存）
- 消去 : 通知本文をタップ、またはスワイプ
  - Chromeの通知ボタンは最大2個のため。設定で「次へ／消去」ボタン構成や、本文タップの動作（消去／次へ／アプリを開く）を変更可能

## ファイル
- index.html … 画面（一覧・追加・記事詳細・設定）
- core.js … 分割・保存(IndexedDB)・通知表示の共通処理
- sw.js … Service Worker（通知ボタン処理・オフライン対応）
- manifest.webmanifest … インストール・共有ターゲット設定
