# AGENTS.md（AI エージェント・協力者向けの決まり）

このリポジトリで作業する AI（Claude Code など）と協力者が、最初に読むものです。作りの説明は [DESIGN.md](DESIGN.md)、使い方は [README](../README.md) にあります。

## このプロジェクト

YouTube の maimai 譜面確認動画に simai の譜面を重ねて確かめ、動画から simai の下書きも作る Chrome 拡張機能（Manifest V3）です。個人の非公式ツールで、株式会社セガとは関係ありません。

- Chrome に読み込むのは `extension/` フォルダ。
- ビルドはない。ファイルを直したら、`chrome://extensions` でカードの「更新」を押し、YouTube を再読み込みする。

## 開発の環境

- **PC に Node などを入れない。** テストや道具は Docker で動かす。

  ```
  docker compose run --rm test
  ```

  道具を動かすとき: `docker compose run --rm test node tools/compare-draft.js 下書き.simai 答え.simai`
- YouTube 上の動きは `docker compose run --rm youtube-check` で撮れる（出力は `.check/`、git には入れない）。ただし Docker の中の Chromium は 1 倍速で 1 秒 10 コマほどしか処理できないので、下書きの精度を測るときは `DRAFT_RATE=0.25` にする。
- **YouTube の動画を、ヘッドレスや Docker の中で何度も再生しない。** 続けて動かすと YouTube 側で再生できなくなることがある。実際の動画での確認は、持ち主が自分の Chrome で行う。

## ブランチと流れ

| ブランチ | 役割 |
| --- | --- |
| `main` | いま配る版（v0.2 の機能とバグの修正） |
| `v0.3-radar` | v0.3（分析タブ）。main の上に積む |

1. 作業を始める前に `git fetch` して、ほかの人の更新がないか確かめる。
2. バグの修正は main（または main から作った `fix/〜`）。新しい機能は `feature/〜`。
3. main に入れた修正は、`v0.3-radar` にも取り込む（`git switch v0.3-radar` → `git merge main` → テスト → push）。プッシュ済みのブランチは rebase せず merge にする（ほかの人の手元が壊れないように）。
4. バグ報告は GitHub の Issue に貯める。コミットの説明に `#番号` を書く。直しても、実際の動画で確かめるまでは閉じない。
5. コミット・プッシュは、持ち主に頼まれたときだけ。

## コードの決まり

- **`lib/` は DOM を使わない。** ブラウザと Node の両方で読めるように、ファイルの終わりで `module.exports` か `root.SimaiXxx` に置く（DESIGN.md の「モジュールの作り」）。
- 新しいファイルは、計算なら `extension/lib/` の近い所、画面に出すものなら `extension/ui/` に置き、`extension/manifest.json` の `js` に足す。**並び＝読み込む順**なので、使われる側を先に書く。
- YouTube のページの作りに依存する所は `ui/youtube.js`、maiノーツ・simai wiki の分は `ui/pages.js` にまとめる。
- simai wiki は Docker の中のブラウザには 403 を返すので、自動では確かめられない（持ち主の Chrome で確かめる）。maiノーツは Docker で確かめられる。
- `innerHTML` は使わない（YouTube の Trusted Types で止められる）。要素を組み立てる。
- 時計は動画の再生位置だけ。`setInterval` などで自分の時計を持たない。
- 外へ通信を増やさない。増やすときは持ち主に相談し、`manifest.json` の `host_permissions` と README の説明も直す。
- 公式の画像・効果音、ほかのプロジェクトのコードは使わない。数値や考え方を参考にしたときは、コメントに出どころを書く。
- 動きを変えたら `test/` にテストを足す。答えの譜面は `test/fixtures/` に置く。

## 書き方

- コメント・README・ドキュメントは日本語。中学生でも読める、やさしい言葉で書く（例：「キャリブレーション」より「円を合わせる」）。
- パネルの文言も同じ。何をすればよいかが分かる文にする。
- コミットの説明も日本語で、1 行目に何をしたか、続けて理由と Issue 番号。

## 公開してよいもの・いけないもの

- リポジトリは公開。個人の情報（名前・メールアドレス・問い合わせをくれた人の情報）は書かない。
- `docs/note/`（記事の下書き）は、持ち主が決めるまでコミットしない。
- 動画や譜面の情報を外のサービスへ送らない。

## よく使う場所

| 見たいもの | 場所 |
| --- | --- |
| simai の書き方 | `extension/lib/simai/parse.js` の先頭、simai 語の譜面書式（w.atwiki.jp/simai/pages/1002.html・509.html） |
| ノーツの色・形 | `extension/ui/overlay.js` の `COLORS` |
| 光らせる時間・流れる速さ | `extension/lib/geometry/flash.js` |
| 下書きの精度を測る | `tools/analyze-draft.js`、`tools/compare-draft.js`、`tools/compare-kinds.js` |
| 分析タブのタグとレーダー（v0.3） | `extension/lib/analyze.js`、`extension/ui/analysis-panel.js`、`test/analyze.test.js`、デザイン案は `docs/design/` |
| maiノーツ・simai wiki で分析（v0.3） | `extension/page.js`、`extension/ui/pages.js`（ページの作りに依存する所）、`extension/lib/pagechart.js`、`test/pagechart.test.js` |
| 見本の譜面 | `test/fixtures/`（OV3RCLOCK 14+ は YouTube `VjAMhNeq0Nk`、最初のノーツ 8.800 秒、BPM 118） |
| バグ報告 | GitHub の Issue、`docs/simai-overlay-bug-reports.md` |
