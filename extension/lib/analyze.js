// 譜面の分析: maiノーツのタグ（https://mai-notes.com のタグ一覧）に当たる場所を探し、6 つの軸のレーダーを出す。
// 入力は SimaiTiming.buildTimeline() の結果（時刻つきのノーツ一覧）と parse() の bpmEvents。
// タグの判定は 3 種類:
//   rule   … 譜面だけで決まる（ここでのルールで判定）
//   est    … 目安（手の割り当ての見当や、比べる値を使う。外れることがある）
//   manual … 人が付ける（自動では判定しない）
// 拡張機能では globalThis.SimaiAnalyze、Node では require() で使う。
(function (root) {
  'use strict';

  // ---- タグの一覧（分類と並びは maiノーツのタグ一覧のまま） ----
  // min: このか所数以上で「当たり」にする（頻出が条件のタグは大きめ）
  const CATS = ['おすすめ', '傾向', 'タップ', 'スライド基礎', 'スライド応用', 'タッチ'];
  const TAGS = [
    ['yabai', 'やべー譜面', 'おすすめ', 'manual'],
    ['practice', '練習におすすめ', 'おすすめ', 'manual'],
    ['standard', 'maimai定番ソング', 'おすすめ', 'manual'],

    ['local', '局所難', '傾向', 'est'],
    ['overall', '全体難', '傾向', 'est'],
    ['score', 'スコア難', '傾向', 'est'],
    ['mixphrase', '混フレ', '傾向', 'est', 4],
    ['volume', '物量', '傾向', 'rule'],
    ['holdhard', 'ホールド難', '傾向', 'est', 5],
    ['slidehard', 'スライド難', '傾向', 'est', 6],
    ['soflan', 'ソフラン', '傾向', 'rule'],
    ['wrap', '巻き込み注意', '傾向', 'est', 4],

    ['randa', '乱打', 'タップ', 'rule'],
    ['jack', '縦連', 'タップ', 'rule'],
    ['fasttrill', '速いトリル', 'タップ', 'rule'],
    ['minijack', '微縦連', 'タップ', 'rule', 12], // 「頻出」なので多めに
    ['trill', 'トリル', 'タップ', 'rule'],
    ['axistrill', '軸押しトリル', 'タップ', 'rule'],
    ['eachhard', 'イーチ難', 'タップ', 'est', 3],
    ['fastspin', '速い回転', 'タップ', 'rule'],
    ['slowspin', '遅い回転', 'タップ', 'rule'],
    ['accelspin', '加減速回転', 'タップ', 'rule'],
    ['eachspin', 'イーチ回転', 'タップ', 'rule'],
    ['turn', '折り返し', 'タップ', 'rule'],
    ['fastswipe', '速い流し', 'タップ', 'rule'],
    ['slowswipe', '遅い流し', 'タップ', 'rule'],
    ['gekisho', '激唱配置', 'タップ', 'est', 2],
    ['rhythm', 'リズム難', 'タップ', 'est', 8],
    ['swing', 'ハネリズム', 'タップ', 'rule'],
    ['touchmix', 'タッチ複合', 'タップ', 'rule'],
    ['amemai', 'アメマイ赤配置', 'タップ', 'rule'],
    ['hoshizora', 'ほしぞらスペクタクル配置', 'タップ', 'est'],
    ['outlaw', 'アウトロー配置', 'タップ', 'est'],

    ['tapfire', 'タップで発射', 'スライド基礎', 'rule', 2],
    ['handswap', '持ち替え', 'スライド基礎', 'est', 3],
    ['onestroke', '一筆書き', 'スライド基礎', 'est', 2],
    ['chain', '連結スライド', 'スライド基礎', 'rule'],
    ['cross', '交差', 'スライド基礎', 'est', 2],
    ['future', 'Future白配置', 'スライド基礎', 'est'],
    ['umiyuri', 'ウミユリ配置', 'スライド基礎', 'rule', 2],
    ['mahoujin', '魔法陣', 'スライド基礎', 'rule'],
    ['samefast', '連続同始点(8分未満)', 'スライド基礎', 'rule'],
    ['sameslow', '連続同始点(8分以上)', 'スライド基礎', 'rule'],

    ['alternate', '連続(交互)', 'スライド応用', 'rule'],
    ['roundtrip', '往復スライド', 'スライド応用', 'rule'],
    ['earlyclear', '早消し', 'スライド応用', 'est', 8],
    ['speeddiff', '速度違い', 'スライド応用', 'rule'],
    ['stop', '停止', 'スライド応用', 'rule'],
    ['cycle', 'サイクル配置', 'スライド応用', 'rule'],
    ['slipflip', 'スリップフリップ配置', 'スライド応用', 'rule'],
    ['deathscythe', 'デスサ配置', 'スライド応用', 'est'],
    ['sugarbitter', 'シュガビタ配置', 'スライド応用', 'rule'],

    ['touchranda', 'タッチ乱打', 'タッチ', 'rule'],
    ['touchswipe', 'タッチ流し', 'タッチ', 'rule'],
    ['touchspin', 'タッチ回転', 'タッチ', 'rule'],
    ['touchwrap', 'タッチ巻き込み', 'タッチ', 'est', 4],
    ['touchbind', '拘束タッチホールド', 'タッチ', 'est'],
  ].map(([id, name, cat, mode, min]) => ({ id, name, cat, mode, min: min || 1 }));

  // レーダーの 6 軸と、軸に入るタグ（軸を押すとこの分類のタグだけを見せる）
  const AXES = [
    { id: 'volume', name: '物量', tags: ['volume', 'local', 'overall'] },
    { id: 'tap', name: 'タップ', tags: ['randa', 'jack', 'minijack', 'trill', 'fasttrill', 'axistrill', 'eachhard', 'hoshizora'] },
    { id: 'swipe', name: '流し・回転', tags: ['fastswipe', 'slowswipe', 'fastspin', 'slowspin', 'accelspin', 'eachspin', 'turn', 'gekisho', 'outlaw'] },
    { id: 'slide', name: 'スライド', tags: TAGS.filter((t) => t.cat === 'スライド基礎' || t.cat === 'スライド応用').map((t) => t.id).concat(['slidehard']) },
    { id: 'touch', name: 'タッチ', tags: ['touchranda', 'touchswipe', 'touchspin', 'touchwrap', 'touchbind', 'touchmix'] },
    { id: 'rhythm', name: 'リズム', tags: ['swing', 'amemai', 'rhythm', 'mixphrase', 'soflan'] },
  ];

  // ---- 小さな道具 ----
  const EPS = 0.005; // 同時とみなす秒
  const isButton = (e) => e.kind === 'tap' || e.kind === 'hold';
  const isTouch = (e) => e.kind === 'touch' || e.kind === 'touchHold';
  const side = (p) => (p <= 4 ? 'R' : 'L'); // 1〜4 は右半分、5〜8 は左半分
  const step8 = (a, b) => { const d = (((b - a) % 8) + 8) % 8; return d === 1 ? 1 : d === 7 ? -1 : 0; };
  const dist8 = (a, b) => { const d = (((b - a) % 8) + 8) % 8; return Math.min(d, 8 - d); };
  // タッチの角度を 16 分割の番号に（A・B はボタンと同じ角度、D・E はボタンの間、C は null）
  const touchAngle = (e) => (e.area === 'C' ? null : e.area === 'A' || e.area === 'B' ? (e.pos - 1) * 2 + 1 : (e.pos - 1) * 2);
  const step16 = (a, b) => { const d = (((b - a) % 16) + 16) % 16; return d >= 1 && d <= 2 ? 1 : d >= 14 ? -1 : 0; };
  const dist16 = (a, b) => { const d = (((b - a) % 16) + 16) % 16; return Math.min(d, 16 - d); };

  function bpmAt(map, beat) {
    let s = map[0];
    for (const m of map) { if (m.beat <= beat + 1e-9) s = m; else break; }
    return s ? s.bpm : 120;
  }

  // 同じ時刻のノーツを 1 つの組に
  function groupByTime(list) {
    const out = [];
    for (const e of list) {
      const g = out[out.length - 1];
      if (g && Math.abs(e.time - g.time) <= EPS) g.notes.push(e);
      else out.push({ time: e.time, beat: e.beat, measure: e.measure, notes: [e] });
    }
    return out;
  }

  // 連なり: gap 秒以内に続き、pred を満たす組の並び
  function chains(groups, gap, pred) {
    const out = [];
    let cur = [];
    for (const g of groups) {
      const prev = cur[cur.length - 1];
      if (pred(g) && (!prev || g.time - prev.time <= gap)) cur.push(g);
      else {
        if (cur.length) out.push(cur);
        cur = pred(g) ? [g] : [];
      }
    }
    if (cur.length) out.push(cur);
    return out;
  }

  // 当たった 1 か所: { t0, t1（秒、first なし）, measure, m1（小節）, notes（重ねて光らせるノーツ）, gap（一番短い間隔の秒）}
  function hitOf(notes, extra) {
    const list = notes.filter(Boolean);
    let t0 = Infinity, t1 = -Infinity, m0 = Infinity, m1 = -Infinity;
    for (const n of list) {
      t0 = Math.min(t0, n.time); t1 = Math.max(t1, n.endTime != null ? n.endTime : n.time);
      m0 = Math.min(m0, n.measure); m1 = Math.max(m1, n.measure);
    }
    return Object.assign({ t0, t1, measure: m0, m1, notes: list }, extra || {});
  }

  const flat = (groups) => groups.flatMap((g) => g.notes);
  function minGap(groups) {
    let m = Infinity;
    for (let i = 1; i < groups.length; i++) m = Math.min(m, groups[i].time - groups[i - 1].time);
    return m;
  }

  // ---- 本体 ----
  // timeline: buildTimeline() の結果、bpmEvents: parse() の bpmEvents
  // opts: { level: 譜面定数（スコア難に使う。なければ判定しない）}
  function analyze(timeline, bpmEvents, opts) {
    opts = opts || {};
    const map = timeline.tempoMap;
    const events = timeline.events;
    const found = {};
    for (const t of TAGS) found[t.id] = [];
    const add = (id, hit) => found[id].push(hit);
    const notes = {}; // タグごとの一言（最速など）

    const hits = events.filter((e) => e.kind !== 'slide');
    const slides = events.filter((e) => e.kind === 'slide');
    const buttons = hits.filter(isButton);
    const touches = hits.filter(isTouch);
    const bg = groupByTime(buttons);
    const allG = groupByTime(hits);
    const single = (g) => g.notes.length === 1;
    const startT = events.length ? Math.min(...events.map((e) => e.time)) : 0;
    const endT = events.length ? Math.max(...events.map((e) => e.endTime)) : 0;
    const dur = Math.max(1, endT - startT);
    const beatSec = (e) => 60 / bpmAt(map, e.beat);
    // 秒の間隔を、その時の BPM での「n 分」に
    const noteValue = (gap, e) => {
      const div = (4 * beatSec(e)) / gap;
      const vals = [4, 6, 8, 12, 16, 24, 32, 48, 64];
      return `${vals.reduce((a, b) => (Math.abs(b - div) < Math.abs(a - div) ? b : a))}分`;
    };

    // ===== タップ =====
    const sChains = chains(bg, 0.3, single);
    for (const ch of sChains) {
      const p = ch.map((g) => g.notes[0].pos);

      // 縦連・微縦連: 同じ位置が続く
      for (let i = 0; i < ch.length;) {
        let j = i + 1;
        while (j < ch.length && p[j] === p[i]) j++;
        const run = ch.slice(i, j);
        if (run.length >= 4) add('jack', hitOf(flat(run), { gap: minGap(run) }));
        else if (run.length >= 2 && minGap(run) <= 0.2) add('minijack', hitOf(flat(run), { gap: minGap(run) }));
        i = j;
      }

      // トリル・軸押しトリル: 1 つおきに同じ位置
      for (let s = 0; s + 1 < ch.length;) {
        const A = p[s];
        let j = s + 1;
        while (j < ch.length && ((j - s) % 2 === 0 ? p[j] === A : p[j] !== A)) j++;
        const run = ch.slice(s, j);
        const odd = new Set(run.filter((_, k) => k % 2 === 1).map((g) => g.notes[0].pos));
        const g = minGap(run);
        if (odd.size === 1 && run.length >= 5 && g <= 0.25) {
          add('trill', hitOf(flat(run), { gap: g }));
          if (g <= 0.066) add('fasttrill', hitOf(flat(run), { gap: g }));
          s = j - 1;
        } else if (odd.size >= 2 && run.length >= 6 && g <= 0.25) {
          add('axistrill', hitOf(flat(run), { gap: g }));
          s = j - 1;
        } else s++;
      }

      // 流し・回転・折り返し: 隣の位置へ同じ向きに続く
      const dirs = p.map((v, k) => (k ? step8(p[k - 1], v) : 0));
      const segs = []; // { from, to（組の番号）, dir }
      for (let k = 1; k < ch.length;) {
        if (!dirs[k]) { k++; continue; }
        let j = k;
        while (j + 1 < ch.length && dirs[j + 1] === dirs[k]) j++;
        segs.push({ from: k - 1, to: j, dir: dirs[k] });
        k = j + 1;
      }
      for (const sg of segs) {
        const run = ch.slice(sg.from, sg.to + 1);
        const g = minGap(run);
        const gaps = run.slice(1).map((x, k) => x.time - run[k].time);
        if (run.length >= 8) {
          add(g <= 0.051 ? 'fastspin' : 'slowspin', hitOf(flat(run), { gap: g }));
          if (Math.max(...gaps) / Math.min(...gaps) >= 1.45) add('accelspin', hitOf(flat(run), { gap: g }));
        } else if (run.length >= 4) {
          add(g <= 0.076 ? 'fastswipe' : 'slowswipe', hitOf(flat(run), { gap: g }));
        }
      }
      for (let k = 1; k < segs.length; k++) {
        const a = segs[k - 1], b = segs[k];
        if (a.to === b.from && a.dir === -b.dir && a.to - a.from >= 2 && b.to - b.from >= 2) {
          const run = ch.slice(a.from, b.to + 1);
          add('turn', hitOf(flat(run), { gap: minGap(run) }));
        }
      }

      // 乱打: 速い単押しが、離れた位置へ飛びながら続く
      if (ch.length >= 8 && minGap(ch) <= 0.2) {
        let jumps = 0, far = 0;
        for (let k = 1; k < p.length; k++) {
          const d = dist8(p[k - 1], p[k]);
          if (d >= 2 && !(k >= 2 && p[k] === p[k - 2])) jumps++;
          if (d >= 3) far++;
        }
        const lanes = new Set(p).size;
        if (jumps / (p.length - 1) >= 0.6 && lanes >= 5) {
          add('randa', hitOf(flat(ch), { gap: minGap(ch) }));
          if (ch.length >= 12 && far / (p.length - 1) >= 0.6) add('hoshizora', hitOf(flat(ch), { gap: minGap(ch) }));
        }
      }
    }

    // イーチ回転: 2 つの同時押しが、それぞれ隣へ動き続ける
    {
      const pairs = chains(bg, 0.3, (g) => g.notes.length === 2);
      for (const ch of pairs) {
        let run = [ch[0]], dA = 0, dB = 0;
        const flush = () => { if (run.length >= 4) add('eachspin', hitOf(flat(run), { gap: minGap(run) })); };
        for (let k = 1; k < ch.length; k++) {
          const [a, b] = run[run.length - 1].notes.map((n) => n.pos);
          const [c, d] = ch[k].notes.map((n) => n.pos);
          // どちらの組み合わせで動いたか
          let m = null;
          if (step8(a, c) && step8(b, d)) m = [step8(a, c), step8(b, d), [c, d]];
          else if (step8(a, d) && step8(b, c)) m = [step8(a, d), step8(b, c), [d, c]];
          if (m && (run.length === 1 || (m[0] === dA && m[1] === dB))) {
            dA = m[0]; dB = m[1];
            ch[k].notes.sort((x, y) => m[2].indexOf(x.pos) - m[2].indexOf(y.pos));
            run.push(ch[k]);
          } else { flush(); run = [ch[k]]; dA = dB = 0; }
        }
        flush();
      }
    }

    // イーチ難（目安）: 速い同時押しが 4 つ以上続き、位置が変わっていく
    for (const ch of chains(allG, 0.2, (g) => g.notes.length >= 2)) {
      if (ch.length < 4) continue;
      const keys = new Set(ch.map((g) => g.notes.map((n) => n.pos || n.area).sort().join()));
      if (keys.size >= 3) add('eachhard', hitOf(flat(ch), { gap: minGap(ch) }));
    }

    // 激唱配置・アウトロー配置（目安）: 同時押し 2 つの間を、短い流しがつなぐ
    {
      const between = (a, b, dir) => { const out = []; for (let x = a; x !== b; x = ((x - 1 + dir + 8) % 8) + 1) out.push(x); out.push(b); return out; };
      const idx = bg.map((g, k) => (g.notes.length === 2 ? k : -1)).filter((k) => k >= 0);
      const links = []; // つながった同時押しの組 [k1, k2]
      for (let n = 1; n < idx.length; n++) {
        const k1 = idx[n - 1], k2 = idx[n];
        const mid = bg.slice(k1 + 1, k2);
        if (!mid.length || mid.length > 4 || bg[k2].time - bg[k1].time > 0.7 || !mid.every(single)) continue;
        const [a, b] = bg[k1].notes.map((x) => x.pos);
        const [c, d] = bg[k2].notes.map((x) => x.pos);
        const ok = (p, q, r, s) => {
          const d1 = dist8(p, q), d2 = dist8(r, s);
          if (d1 < 1 || d1 > 3 || d2 < 1 || d2 > 3) return null;
          // 近いほうの向き（1〜3 つ先なので、時計回りに 4 以下なら時計回り）
          const dir1 = ((q - p + 8) % 8) <= 4 ? 1 : -1, dir2 = ((s - r + 8) % 8) <= 4 ? 1 : -1;
          const lanes = new Set([...between(p, q, dir1), ...between(r, s, dir2)]);
          if (!mid.every((g) => lanes.has(g.notes[0].pos))) return null;
          return { mirror: dir1 === -dir2 };
        };
        const r = ok(a, c, b, d) || ok(a, d, b, c);
        if (r) links.push({ k1, k2, mirror: r.mirror });
      }
      for (const l of links) if (l.mirror) add('gekisho', hitOf(flat(bg.slice(l.k1, l.k2 + 1))));
      // アウトロー: つながりが 3 つ以上続き、同時押しの位置が 1 つずつずれていく
      let run = [];
      const flush = () => { if (run.length >= 3) add('outlaw', hitOf(flat(bg.slice(run[0].k1, run[run.length - 1].k2 + 1)))); };
      for (const l of links) {
        const prev = run[run.length - 1];
        const shift = (x, y) => { const A = bg[x].notes.map((n) => n.pos), B = bg[y].notes.map((n) => n.pos); return A.some((u) => B.some((v) => dist8(u, v) === 1)); };
        if (prev && prev.k2 === l.k1 && shift(l.k1, l.k2)) run.push(l);
        else { flush(); run = shift(l.k1, l.k2) ? [l] : []; }
      }
      flush();
    }

    // ===== リズム =====
    {
      const times = allG.map((g) => g.beat);
      const near = (x, y) => Math.abs(x - y) < 0.02;
      // ハネリズム: 2:1 の間隔（3 連の真ん中を抜いた形）が 3 回以上続く
      for (const u of [1 / 3, 1 / 6]) {
        let k = 0;
        while (k + 2 < times.length) {
          let j = k;
          while (j + 2 < times.length && near(times[j + 1] - times[j], 2 * u) && near(times[j + 2] - times[j + 1], u)) j += 2;
          const aligned = Math.abs(((times[k] / (3 * u)) % 1 + 1) % 1) < 0.05 || Math.abs(((times[k] / (3 * u)) % 1 + 1) % 1) > 0.95;
          if (j - k >= 6 && aligned) { add('swing', hitOf(flat(allG.slice(k, j + 1)))); k = j; } else k++;
        }
      }
      // アメマイ赤: 付点 8 分（0.75 拍）が 4 回以上続く
      for (let k = 0; k + 1 < times.length;) {
        let j = k;
        while (j + 1 < times.length && near(times[j + 1] - times[j], 0.75)) j++;
        if (j - k >= 4) { add('amemai', hitOf(flat(allG.slice(k, j + 1)))); k = j; } else k++;
      }
      // リズム難（目安）: 16 分・3 連・32 分のどれにも乗らない位置
      // 混フレ（目安）: 1 小節の中に 16 分の裏と 3 連が両方ある
      const onGrid = (b, u) => { const x = b / u; return Math.abs(x - Math.round(x)) < 0.02; };
      const byMeasure = new Map();
      for (let k = 0; k < allG.length; k++) {
        const g = allG[k];
        // 速い流しや回転の中のノーツは、リズムではなく速さなので数えない
        const fast = (k > 0 && g.time - allG[k - 1].time < 0.09) || (k + 1 < allG.length && allG[k + 1].time - g.time < 0.09);
        if (fast) continue;
        if (!onGrid(g.beat, 1 / 8) && !onGrid(g.beat, 1 / 6)) add('rhythm', hitOf(g.notes));
        const m = byMeasure.get(g.measure) || { s16: false, s3: false, groups: [] };
        if (onGrid(g.beat, 1 / 4) && !onGrid(g.beat, 1 / 2)) m.s16 = true;
        if (onGrid(g.beat, 1 / 6) && !onGrid(g.beat, 1 / 2)) m.s3 = true;
        m.groups.push(g);
        byMeasure.set(g.measure, m);
      }
      for (const m of byMeasure.values()) if (m.s16 && m.s3) add('mixphrase', hitOf(flat(m.groups)));
    }

    // タッチ複合: 速い流れの中で、ボタンとタッチが入れ替わりながら続く
    for (const ch of chains(allG, 0.25, () => true)) {
      const kinds = ch.map((g) => (g.notes.some(isTouch) ? (g.notes.some(isButton) ? 'both' : 'touch') : 'button'));
      let sw = 0, from = 0;
      for (let k = 1; k <= ch.length; k++) {
        const changed = k < ch.length && (kinds[k] !== kinds[k - 1] || kinds[k] === 'both');
        if (changed) sw++;
        else if (k === ch.length || kinds[k] === kinds[k - 1]) {
          if (sw >= 4) add('touchmix', hitOf(flat(ch.slice(from, k))));
          sw = 0; from = k;
        }
      }
    }

    // ===== 傾向 =====
    // 2 秒ごとの混み具合
    const win = [];
    for (let t = startT; t < endT; t += 1) {
      const n = events.filter((e) => e.time >= t && e.time < t + 2).length;
      win.push({ t, n });
    }
    const top = win.reduce((a, b) => Math.max(a, b.n), 0);
    const nonEmpty = win.map((w) => w.n).filter((n) => n > 0).sort((a, b) => a - b);
    const median = nonEmpty.length ? nonEmpty[nonEmpty.length >> 1] : 0;
    const winNotes = (w) => events.filter((e) => e.time >= w.t && e.time < w.t + 2);
    if (median && top / median >= 2.3) {
      for (const w of win) if (w.n >= top * 0.85) add('local', hitOf(winNotes(w)));
      notes.local = `一番混む 2 秒は ${top} ノーツ（ふつうは ${median}）`;
    }
    if (win.length && win.filter((w) => w.n >= top * 0.6).length / win.length >= 0.45) {
      add('overall', hitOf(events, { whole: true }));
      notes.overall = `2 秒あたり ${top} の 6 割以上の所が、曲の ${Math.round((100 * win.filter((w) => w.n >= top * 0.6).length) / win.length)}%`;
    }
    const total = timeline.events.length;
    if (total / dur >= 6.5 || total >= 900) {
      add('volume', hitOf(events, { whole: true }));
      notes.volume = `${total} ノーツ・1 秒あたり ${(total / dur).toFixed(1)}`;
    }
    if (opts.level) {
      if (opts.level >= 12 && total < 45 * opts.level) {
        add('score', hitOf(events, { whole: true }));
        notes.score = `定数 ${opts.level} にしてはノーツが少ない（${total}）`;
      }
    } else notes.score = '定数が分からないので判定していません（① で曲を選ぶと判定します）';
    {
      const bpms = [];
      for (const b of bpmEvents) if (!bpms.length || Math.abs(bpms[bpms.length - 1].bpm - b.bpm) > 0.01) bpms.push(b);
      if (bpms.length >= 2) {
        for (const b of bpms.slice(1)) {
          const after = events.find((e) => e.beat >= b.beat - 1e-9);
          if (after) add('soflan', hitOf([after]));
        }
        notes.soflan = `BPM ${[...new Set(bpms.map((b) => b.bpm))].join(' → ')}`;
      }
    }
    // ホールド難（目安）: 押している間にほかを 3 つ以上叩く、またはホールドが重なる
    for (const h of buttons.filter((e) => e.kind === 'hold')) {
      const during = hits.filter((e) => e !== h && e.time > h.time + EPS && e.time < h.endTime - EPS);
      const overlap = during.some((e) => e.kind === 'hold');
      if (during.length >= 3 || overlap) add('holdhard', hitOf([h, ...during]));
    }
    // スライド難（目安）: 別々に叩いたスライドが、同時に 2 本以上動いている
    for (let i = 0; i < slides.length; i++) {
      for (let j = i + 1; j < slides.length; j++) {
        const a = slides[i], b = slides[j];
        if (b.time - a.time <= EPS) continue;
        if (b.slideStart >= a.endTime) break;
        if (Math.min(a.endTime, b.endTime) - Math.max(a.slideStart, b.slideStart) >= 0.15) add('slidehard', hitOf([a, b]));
      }
    }
    // 巻き込み注意（目安）: スライドの終わる所や隣を、終わった直後に叩く
    for (const s of slides) {
      const near = buttons.filter((e) => e.time > s.endTime - 0.05 && e.time < s.endTime + 0.12 && dist8(e.pos, s.end) <= 1 && !(e.slideHead && e.pos === s.end));
      if (near.length) add('wrap', hitOf([s, ...near]));
    }

    // ===== スライド =====
    const starAt = (s) => hits.find((e) => e.slideHead && e.pos === s.start && Math.abs(e.time - s.time) <= EPS);
    const withStar = (s) => [starAt(s), s];
    for (const s of slides) {
      const wait = s.slideStart - s.time;
      const bs = beatSec(s);
      // タップで発射: 星が動き出す瞬間に、ほかのノーツを叩く
      const fire = hits.filter((e) => Math.abs(e.time - s.slideStart) <= 0.02 && Math.abs(e.time - s.time) > EPS);
      if (fire.length) add('tapfire', hitOf([...withStar(s), ...fire]));
      // 持ち替え（目安）: なぞっている前半に、星と同じ側の手がほかを叩く（反対の手でなぞる）
      const H = side(s.start);
      const half = s.slideStart + (s.endTime - s.slideStart) / 2;
      const busy = hits.filter((e) => e.time >= s.slideStart - EPS && e.time <= half && e.pos && !isTouch(e));
      if (busy.some((e) => side(e.pos) === H) && !busy.some((e) => side(e.pos) !== H)) add('handswap', hitOf([...withStar(s), ...busy]));
      // 連結スライド
      if (s.segments.length >= 2) add('chain', hitOf(withStar(s)));
      // ウミユリ: なぞっている間に、ほかを 2 つ以上叩く
      const inside = hits.filter((e) => e.time > s.slideStart + EPS && e.time < s.endTime - EPS);
      if (inside.length >= 2) add('umiyuri', hitOf([...withStar(s), ...inside]));
      // 停止: 動き出すまでが 4 分 1 つより長い
      if (wait > bs * 1.1) add('stop', hitOf(withStar(s), { detail: `${(wait / bs).toFixed(1)} 拍待つ` }));
      // 往復スライド（1 本の中で戻る）
      const pts = [s.start, ...s.segments.map((g) => g.points[g.points.length - 1])];
      for (let k = 2; k < pts.length; k++) if (pts[k] === pts[k - 2]) { add('roundtrip', hitOf(withStar(s))); break; }
      // 早消し（目安）: 速い曲で、短いスライド
      if (60 / bs >= 190 && s.endTime - s.slideStart <= 0.35) add('earlyclear', hitOf(withStar(s)));
    }
    // 往復スライド（2 本が逆向きに重なる）・交差（目安）
    for (let i = 0; i < slides.length; i++) {
      for (let j = i + 1; j < slides.length; j++) {
        const a = slides[i], b = slides[j];
        if (b.slideStart >= a.endTime) break;
        const ov = Math.min(a.endTime, b.endTime) - Math.max(a.slideStart, b.slideStart);
        if (ov < 0.1) continue;
        if (a.start === b.end && a.end === b.start) add('roundtrip', hitOf([...withStar(a), ...withStar(b)]));
        if (side(a.start) !== side(a.end) && side(b.start) !== side(b.end) && side(a.start) !== side(b.start)) add('cross', hitOf([...withStar(a), ...withStar(b)]));
      }
    }
    // 一筆書き（目安）: スライドの終わりに、その終点から次のスライドが出る
    for (const a of slides) {
      const b = slides.find((x) => x !== a && x.start === a.end && x.time >= a.endTime - 0.03 && x.time <= a.endTime + 0.08);
      if (b) add('onestroke', hitOf([...withStar(a), ...withStar(b)]));
    }
    // 星の並び（同じ時刻の星はまとめる）
    const starGroups = groupByTime(hits.filter((e) => e.slideHead));
    const slidesOf = (g) => slides.filter((s) => Math.abs(s.time - g.time) <= EPS);
    // 連続同始点・連続(交互)
    {
      const st = starGroups.filter(single);
      for (let k = 0; k + 1 < st.length;) {
        let j = k;
        while (j + 1 < st.length && st[j + 1].notes[0].pos === st[k].notes[0].pos && st[j + 1].beat - st[j].beat <= 1.01) j++;
        if (j - k >= 2) {
          const run = st.slice(k, j + 1);
          const gb = Math.min(...run.slice(1).map((g, n) => g.beat - run[n].beat));
          add(gb < 0.5 - 1e-6 ? 'samefast' : 'sameslow', hitOf(run.flatMap((g) => [...g.notes, ...slidesOf(g)])));
          k = j;
        } else k++;
      }
      for (let k = 0; k + 3 < st.length;) {
        const A = st[k].notes[0].pos, B = st[k + 1].notes[0].pos;
        let j = k + 1;
        while (j + 1 < st.length && A !== B && st[j + 1].notes[0].pos === ((j + 1 - k) % 2 ? B : A) && st[j + 1].beat - st[j].beat <= 0.5 + 1e-6) j++;
        if (A !== B && j - k >= 3 && st[k + 1].beat - st[k].beat <= 0.5 + 1e-6) {
          add('alternate', hitOf(st.slice(k, j + 1).flatMap((g) => [...g.notes, ...slidesOf(g)])));
          k = j;
        } else k++;
      }
    }
    // 魔法陣: 対角の直線スライドが、始点を 1 つずつずらして続く
    {
      const diag = (s) => s.segments.length === 1 && s.segments[0].shape === '-' && dist8(s.start, s.end) === 4;
      const ds = slides.filter(diag);
      for (let k = 0; k < ds.length;) {
        let j = k, dir = 0;
        while (j + 1 < ds.length && ds[j + 1].beat - ds[j].beat <= 1.01 && step8(ds[j].start, ds[j + 1].start) && (!dir || step8(ds[j].start, ds[j + 1].start) === dir)) { dir = step8(ds[j].start, ds[j + 1].start); j++; }
        if (j - k >= 2) { add('mahoujin', hitOf(ds.slice(k, j + 1).flatMap(withStar))); k = j + 1; } else k++;
      }
    }
    // Future白（目安）: 4 分ごとの星が左右交互に続き、前のスライドをなぞっている間に次を叩く
    {
      const st = starGroups.filter(single);
      for (let k = 0; k < st.length;) {
        let j = k;
        while (j + 1 < st.length && Math.abs(st[j + 1].beat - st[j].beat - 1) < 0.02 && side(st[j + 1].notes[0].pos) !== side(st[j].notes[0].pos)
          && slidesOf(st[j]).some((s) => s.endTime > st[j + 1].time + EPS)) j++;
        if (j - k >= 3) { add('future', hitOf(st.slice(k, j + 1).flatMap((g) => [...g.notes, ...slidesOf(g)]))); k = j; } else k++;
      }
    }
    // 同時のスライドの組: 速度違い・サイクル・スリップフリップ・シュガビタ
    {
      const ARC = ['^', '<', '>'], PQ = ['p', 'q', 'pp', 'qq'];
      const kindOf = (s) => (s.segments.length !== 1 ? 'other' : ARC.includes(s.segments[0].shape) ? 'arc' : PQ.includes(s.segments[0].shape) ? 'pq' : s.segments[0].shape === '-' ? 'line' : 'other');
      const pairs = [];
      for (const g of starGroups) {
        const ss = slidesOf(g);
        if (ss.length < 2) continue;
        const durs = ss.map((s) => s.endTime - s.slideStart);
        if (Math.max(...durs) / Math.max(1e-3, Math.min(...durs)) >= 1.3) add('speeddiff', hitOf([...g.notes, ...ss]));
        const ks = ss.map(kindOf).sort().join('+');
        const sameStart = new Set(ss.map((s) => s.start)).size === 1;
        pairs.push({ g, ss, type: ks === 'arc+arc' ? 'AA' : ks === 'pq+pq' ? 'PP' : ks === 'arc+pq' ? 'AP' : sameStart && ks === 'line+line' ? 'LL' : 'X' });
      }
      const near = (a, b) => b.g.beat - a.g.beat <= 2.01;
      const runs = (pred, min, id) => {
        for (let k = 0; k < pairs.length;) {
          let j = k;
          while (j + 1 < pairs.length && near(pairs[j], pairs[j + 1]) && pred(pairs[j], pairs[j + 1])) j++;
          if (j - k + 1 >= min && pred(pairs[k], pairs[Math.min(j, k + 1)])) { add(id, hitOf(pairs.slice(k, j + 1).flatMap((x) => [...x.g.notes, ...x.ss]))); k = j + 1; } else k++;
        }
      };
      runs((a, b) => (a.type === 'AA' && b.type === 'PP') || (a.type === 'PP' && b.type === 'AA'), 2, 'cycle');
      runs((a, b) => a.type === 'AP' && b.type === 'AP', 3, 'slipflip');
      runs((a, b) => a.type === 'LL' && b.type === 'LL', 3, 'sugarbitter');
    }
    // デスサ（目安）: 回るスライドをなぞっている間に、タップが逆向きに流れる
    {
      const rot = (s) => {
        if (s.segments.length !== 1) return 0;
        const sh = s.segments[0].shape, top = [1, 2, 7, 8].includes(s.start);
        if (sh === '>') return top ? 1 : -1;
        if (sh === '<') return top ? -1 : 1;
        if (sh === '^') return ((s.end - s.start + 8) % 8) <= 4 ? 1 : -1;
        if (sh === 'q' || sh === 'qq') return 1;
        if (sh === 'p' || sh === 'pp') return -1;
        return 0;
      };
      for (const s of slides) {
        const r = rot(s);
        if (!r) continue;
        const inside = bg.filter((g) => single(g) && g.time > s.slideStart && g.time < s.endTime);
        let run = 1;
        for (let k = 1; k < inside.length; k++) {
          if (step8(inside[k - 1].notes[0].pos, inside[k].notes[0].pos) === -r) run++; else run = 1;
          if (run === 3) { add('deathscythe', hitOf([...withStar(s), ...flat(inside)])); break; }
        }
      }
    }

    // ===== タッチ =====
    {
      const tg = groupByTime(touches);
      for (const ch of chains(tg, 0.25, (g) => single(g) && touchAngle(g.notes[0]) != null)) {
        const a = ch.map((g) => touchAngle(g.notes[0]));
        const dirs = a.map((v, k) => (k ? step16(a[k - 1], v) : 0));
        for (let k = 1; k < ch.length;) {
          if (!dirs[k]) { k++; continue; }
          let j = k;
          while (j + 1 < ch.length && dirs[j + 1] === dirs[k]) j++;
          const run = ch.slice(k - 1, j + 1);
          if (run.length >= 8) add('touchspin', hitOf(flat(run), { gap: minGap(run) }));
          else if (run.length >= 4) add('touchswipe', hitOf(flat(run), { gap: minGap(run) }));
          k = j + 1;
        }
        if (ch.length >= 6) {
          let jumps = 0;
          for (let k = 1; k < a.length; k++) if (dist16(a[k - 1], a[k]) >= 3) jumps++;
          if (jumps / (a.length - 1) >= 0.5) add('touchranda', hitOf(flat(ch), { gap: minGap(ch) }));
        }
      }
      // タッチ巻き込み（目安）: タッチのすぐ後に、近くのボタンを叩く
      for (const t of touches) {
        const ang = touchAngle(t);
        if (ang == null) continue;
        const after = buttons.filter((e) => e.time > t.time + EPS && e.time <= t.time + 0.15 && dist16((e.pos - 1) * 2 + 1, ang) <= 2);
        if (after.length) add('touchwrap', hitOf([t, ...after]));
      }
      // 拘束タッチホールド（目安）: タッチホールドの間に、別のタッチと、同じ頃にボタンも来る
      for (const h of touches.filter((e) => e.kind === 'touchHold')) {
        const tt = touches.filter((e) => e !== h && e.time > h.time + EPS && e.time < h.endTime);
        const bound = tt.filter((t) => buttons.some((b) => Math.abs(b.time - t.time) <= 0.15));
        if (bound.length) add('touchbind', hitOf([h, ...bound]));
      }
    }

    // ---- まとめ ----
    const tags = TAGS.map((def) => {
      const list = dedupe(found[def.id]).sort((a, b) => a.t0 - b.t0);
      let note = notes[def.id] || '';
      const gaps = list.filter((h) => h.gap && isFinite(h.gap));
      if (!note && gaps.length) {
        const best = gaps.reduce((a, b) => (b.gap < a.gap ? b : a));
        note = `最速 ${noteValue(best.gap, best.notes[0])}`;
      }
      return Object.assign({}, def, { hits: list, hit: def.mode !== 'manual' && list.length >= def.min, note });
    });
    const density = [];
    // 1 秒ごとの数。再生の帯で色分けして積むので、種類ごとにも数える（BREAK は種類より優先）
    for (let t = Math.floor(startT); t < endT; t++) {
      const inSec = events.filter((e) => e.time >= t && e.time < t + 1);
      const by = { tap: 0, hold: 0, slide: 0, touch: 0, brk: 0 };
      for (const e of inSec) {
        if (e.isBreak) by.brk++;
        else if (e.kind === 'hold') by.hold++;
        else if (e.kind === 'slide') by.slide++;
        else if (isTouch(e)) by.touch++;
        else by.tap++;
      }
      density.push({ t, n: inSec.length, by });
    }
    const peak = density.reduce((a, b) => Math.max(a, b.n), 0);
    return { tags, axes: radar(tags, { total, dur, peak }), density, peak, total, dur, start: startT, end: endT, counts: countNotes(timeline.events) };
  }

  // 同じ場所を 2 回数えない（同じノーツの組）
  function dedupe(list) {
    const seen = new Set();
    return list.filter((h) => {
      const k = h.whole ? 'whole' : `${h.t0.toFixed(3)}-${h.t1.toFixed(3)}-${h.notes.length}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  // 6 軸: その分類で当たったノーツの数（1 分あたり、速さで重み）を 0〜100 に
  function radar(tags, info) {
    const byId = Object.fromEntries(tags.map((t) => [t.id, t]));
    const perMin = 60 / info.dur;
    const sat = (x, k) => Math.round(100 * (1 - Math.exp(-x / k)));
    const weight = (h) => (h.gap && h.gap <= 0.07 ? 1.5 : 1);
    const amount = (ids) => {
      let n = 0;
      for (const id of ids) {
        const t = byId[id];
        if (!t || t.mode === 'manual' || !t.hit) continue;
        for (const h of t.hits) if (!h.whole) n += h.notes.length * weight(h);
      }
      return n * perMin;
    };
    return AXES.map((a) => {
      let v;
      if (a.id === 'volume') v = Math.min(100, Math.round(100 * (0.5 * (info.total / info.dur) / 9 + 0.5 * info.peak / 22)));
      else if (a.id === 'rhythm') v = sat(amount(a.tags) + (byId.soflan.hit ? 30 : 0), 60);
      else v = sat(amount(a.tags), a.id === 'tap' || a.id === 'swipe' ? 120 : 80);
      return Object.assign({}, a, { value: v });
    });
  }

  // ノーツの数を、公式（OTOGE DB）と同じ分け方で数える。
  // BREAK は種類より先に BREAK へ、タッチホールドはホールドへ、星の頭はタップへ入る
  function countNotes(events) {
    const c = { total: 0, tap: 0, hold: 0, slide: 0, touch: 0, break: 0 };
    for (const e of events) {
      c.total++;
      if (e.isBreak) c.break++;
      else if (e.kind === 'hold' || e.kind === 'touchHold') c.hold++;
      else if (e.kind === 'slide') c.slide++;
      else if (e.kind === 'touch') c.touch++;
      else c.tap++;
    }
    return c;
  }

  const api = { analyze, countNotes, TAGS, CATS, AXES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SimaiAnalyze = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
