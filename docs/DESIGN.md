# 設計（simai overlay）

譜面重ね表示ツールの作りをまとめたものです。使い方は [README](../README.md)、AI や協力者が作業するときの決まりは [AGENTS.md](AGENTS.md) を見てください。

## 目的

- YouTube の譜面確認動画の上に、simai で書いた譜面を重ねて、ずれている所をすぐ見つけられるようにする。
- 動画から simai の下書きを作り、人が目で確かめて直す（全部を自動にはしない）。
- 先の目標は、MaiCreator のような Web 上の simai エディタ。

## 守ること

| 決まり | 理由 |
| --- | --- |
| サーバーを持たない。動画や譜面の情報は外へ送らない | 個人の非公式ツールなので、預かるデータを持たない |
| 外へ通信するのは OTOGE DB の `music-ex.json` を読むときだけ（パネルの ① で「探す」を押したとき。1 日しまっておく） | 曲の BPM・難易度・ノーツ数を自動で入れるため。gamerch はリンクするだけで、読みに行かない |
| 時計は動画の再生位置（`video.currentTime` / `requestVideoFrameCallback` の `mediaTime`）だけ。自分の時計は持たない | 一時停止・シーク・速さを変えても、重ねたノーツが動画とずれないようにする |
| 公式の画像・効果音は使わない。図形と音はすべて自作 | 権利のため |
| ほかのプロジェクトのコードは写さない（HachimiDX などは数値や考え方の参考だけ） | ライセンスのため |
| YouTube では `innerHTML` を使わず、要素を組み立てる | YouTube は Trusted Types を使うので、`innerHTML` は止められる |

## 全体の流れ

```
YouTube のページ
  ├─ background.js（service worker）
  │    アイコンを押す → タブの content.js に「オン / オフ」
  │    content.js から頼まれたら OTOGE DB の曲の一覧を取って渡す（chrome.storage.local に 1 日しまう）
  └─ content script（manifest.json の js の順に読み込む）
       lib/   … DOM を使わない計算。Node のテストからも読む
       ui/    … ページに出すもの（層・パネル・円合わせ・音・YouTube 依存）
       content.js … 全体のつなぎ。状態 S を持ち、動画のコマごとに描く
```

### パネルの手順と、使うモジュール

| 手順 | すること | 主なモジュール |
| --- | --- | --- |
| ① 曲 | 動画のタイトルや曲名から、OTOGE DB の曲と難易度を選ぶ | `lib/songdb.js`、`background.js` |
| ② 譜面 | simai を貼って読む。ノーツの数を出す | `lib/simai/parse.js`、`lib/simai/timing.js` |
| ③ 円 | 判定線の円を自動で探す。手で合わせることもできる | `lib/detect/circle-detect.js`、`ui/calib.js` |
| ④ first | 最初のノーツが円に着く動画の時刻を、再生しながら探す | `lib/detect/first-detect.js` |
| ⑤ 確かめる | 重ねたノーツの場所に動画のノーツがあるかを数え、○ / × を出す | `lib/detect/verify.js`、`lib/geometry/sensors.js` |
| ⑥ 下書き | 動画からタップ・ホールド・星・BREAK・スライド・タッチを拾って simai にする | `lib/detect/draft.js`、`slide-detect.js`、`touch-detect.js` |

描くのは `ui/overlay.js`、パネルは `ui/panel.js`、アンサー音は `ui/sound.js` です。

### 分析タブ（v0.3、`v0.3-radar` ブランチ）

パネルに「合わせる ①〜⑥」と「分析」のタブがあり、分析は ② で読み込んだ譜面に対して自動でかかります。

| 部分 | すること | モジュール |
| --- | --- | --- |
| タグ | [maiノーツ](https://mai-notes.com) のタグ 57 個に当たる場所を探す。印は ● ルール（譜面だけで決まる）・◐ 目安（手の割り当ての見当などを使う）・✎ 手で付ける（動画ごとに保存） | `lib/analyze.js` |
| レーダー | 物量・タップ・流し・回転・スライド・タッチ・リズムの 6 軸。物量以外は、その分類で当たったタグのノーツ数（1 分あたり、速いものは 1.5 倍）を 0〜100 にした値 | `lib/analyze.js` |
| 再生の帯 | 1 秒ごとのノーツ数を種類ごとに積む。押す・ドラッグで動画をその秒へ（④ の first が要る） | `ui/analysis-panel.js` |
| タグの場所 | 小節:拍の一覧・繰り返す・光らせる（重ね表示で点線の輪）・前 / 次 | `ui/analysis-panel.js`、`content.js` |
| リクエスト用 | 選んだタグの名前を「、」でつないでコピー（送るのは持ち主） | `ui/analysis-panel.js`、`lib/pagechart.js` |
| 公式の数 | OTOGE DB の数と、simai から公式と同じ分け方で数えた数を並べる | `lib/analyze.js` の `countNotes`、`ui/analysis-panel.js` |

- `content.js` の状態 S に `analysis`（結果）・`loop`（繰り返す範囲）・`glow`（光らせるノーツ）・`manualTags`・`pickedTags` を持つ。
- `AnalysisView` は `opts.video: false` で、動画なしのページ用になる（再生の操作・繰り返す・光らせるを出さない。`opts.seek` が true なら場所を押すと `actions.seek` を呼ぶ）。

### maiノーツ・simai wiki のページ（`page.js`）

manifest の 2 つ目の content_scripts で、`mai-notes.com/player/*` と `w.atwiki.jp/simai/pages/*` に、simai・分析・分析タブだけを読み込む（重ね表示や動画の部分は読まない）。

- ページの作りに依存する所は `ui/pages.js` だけ（YouTube の `ui/youtube.js` と同じ考え）。
  - maiノーツ: `textarea#simaiInput`（simai）、`.song-info-title .title`（曲名）、`#songInfoLevel .value`（定数）、`#measureSlider`（小節。0 から数える。値を入れて input / change を送ると再生位置が動く）。
  - simai wiki: `#wikibody` の見出し（h2 / h3）が難易度名のとき、次の見出しまでの要素の文字をつなぐ（`innerText` で、`<br>` も改行にする）。
- 公式の数は `SimaiSongDB` で曲名がぴったり合う曲を探し、`SimaiPageChart.pickChart` で譜面を選ぶ（定数・難易度・ノーツの総数の順にしぼる）。simai wiki は定数がページにないので、OTOGE DB で見つかった定数でもう一度分析する（スコア難に使う）。
- 選んだタグなどは `page:<ホスト><パス>:<難易度>` に保存する。
- 分析は `runAnalysis()` で、② の譜面を読んだときと、① で曲を選び直したとき（定数が変わる）にかけ直す。
- しきい値（「何秒以内」「何か所以上」）は見本の譜面 3 つで見当をつけただけで、maiノーツのタグとはまだ見比べていない。

## モジュールの作り

`lib/` のファイルは、ブラウザでも Node でも同じファイルを読めるように、次の形にしています。

```js
(function (root) {
  'use strict';
  // …
  const api = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SimaiParse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

- ブラウザでは `globalThis.SimaiXxx` に置き、ほかのファイルからはその名前で使う。そのため、**manifest.json の `js` の並び＝読み込む順** が大事。使われる側を先に書く。
- ほかの `lib/` のファイルを使うときは `isNode ? require('../geometry/geometry.js') : root.SimaiGeometry` のように両方を書く。
- `ui/` のファイルはブラウザだけで使うので、`root.SimaiPanel = { Panel }` のように置くだけ。

| 名前 | ファイル |
| --- | --- |
| `SimaiParse` / `SimaiTiming` | `lib/simai/parse.js` / `timing.js` |
| `SimaiGeometry` / `SimaiSensors` / `SimaiSlide` / `SimaiFlash` | `lib/geometry/` |
| `SimaiCircleDetect` / `SimaiFirstDetect` / `SimaiVerify` / `SimaiSlideDetect` / `SimaiTouchDetect` / `SimaiDraft` | `lib/detect/` |
| `SimaiSongDB` | `lib/songdb.js` |
| `SimaiAnalyze`（v0.3） | `lib/analyze.js` |
| `SimaiAnalysisPanel`（v0.3） | `ui/analysis-panel.js` |
| `SimaiPageChart` / `SimaiPages`（v0.3） | `lib/pagechart.js` / `ui/pages.js` |
| `SimaiOverlay` / `SimaiPanel` / `SimaiCalibration` / `SimaiSound` / `SimaiYouTube` | `ui/` |

## データ

### 時刻

- 譜面の時刻 `t` は「譜面の始まり（拍 0）」からの秒。動画の時刻 = `first + t`。
- 拍 → 秒は `SimaiTiming.buildTimeline()` が BPM の変わり目ごとに積み上げる（`tempoMap`）。
- 1 小節 = 4 拍。

### 座標

- 円の中心が 0、判定線の半径が 1、右が +x、下が +y。角度は真上 0°、時計回り。
- 画面のピクセルへは `SimaiGeometry` が、動画の黒帯を除いた範囲と、合わせた円（`calib`）から直す。
- タッチセンサーは 34 区画（A1〜A8、B1〜B8、C1・C2、D1〜D8、E1〜E8）。点ではなく範囲（多角形）で持つ（`sensors.js`）。

### 保存するもの（`chrome.storage.local`）

| キー | 中身 |
| --- | --- |
| `video:<動画の ID>`（`storageKey()`） | `simai`、`calib`（円）、`first`、`touch`、`song`、`chartId`、v0.3 では `manualTags`（手で付けたタグ）・`pickedTags`（リクエストに入れるタグ）も |
| `page:<ホスト><パス>:<難易度>`（page.js） | maiノーツ・simai wiki のページごとの `manual`・`picked` |
| `defaults` | 動画をまたいで使う設定：最後に合わせた円（`calib`）・再生の設定（`playback`：ハイスピ・音量など） |
| `SONG_DB_KEY`（background.js） | OTOGE DB の `music-ex.json` と取った時刻 |

保存する項目を足したら、`content.js` の `persist()` と、読み戻す所の両方に書きます。

## 動画を見る仕組み（lib/detect）

すべて「コマの画素を少しだけ見る」作りです。重い画像処理はしません。

- **円**: 白い点だけを残し、細い輪になる中心と半径を探して、最小二乗で当てはめる。何コマか重ねて確かめる。
- **first**: 8 本の線の上を、叩く 0.08〜0.23 秒前の場所で 0.01 秒おきに見る。どのコマでも同じ時刻に叩くことになる光を探し、simai があれば照らし合わせる。
- **確かめる**: ノーツが流れてくる途中（叩く 0.26〜0.06 秒前）の場所を見て数える。first を ±15 コマずらした場合も同時に数え、一番よく重なるずれを出す。タッチとスライドはセンサーの区画の範囲で見る。スライドは色の付いた点だけを判定線の少し内側で見る（白い判定線を数えると、向き違いも○になるため）。
- **下書き**: 線ごとに頭と胴を拾い、色で種類（タップ・星・BREAK・EACH）を見分け、16 分の格子に一番よく乗るずれを引いてから 1/12 拍に丸める。BPM が分からなければ推定する。

しきい値の多くは、見本の動画数本で決めたものです。変えたら、テストと `tools/` の比較スクリプトで、下書きの拾える割合が下がっていないかを確かめます。

## ブランチ

| ブランチ | 役割 |
| --- | --- |
| `main` | いま配る版。v0.2 の機能と、バグの修正 |
| `v0.3-radar` | v0.3（分析タブ：タグとレーダー）。main の上に積む。動くと確かめたら main に入れる |

- バグの修正は main に入れ、`v0.3-radar` には main を取り込む（`git switch v0.3-radar` → `git merge main`）。
- 新しい機能は main から枝を作り、名前は `feature/〜`・`fix/〜` にする。
- バグ報告は GitHub の Issue に貯め、コミットや PR で `#番号` を書く。

## 分かっていない・まだのこと

- しきい値の多くは、実際の動画でまだ詰めていない（特にタッチ・スライドの確かめ）。
- pp・qq の形は、おおよそ（Issue #3）。
- 下書きは EX と BPM の途中の変化をまだ書けない。
