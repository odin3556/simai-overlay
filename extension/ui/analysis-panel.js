// パネルの「分析」タブ: レーダー・密度の帯・タグの一覧。
// 中身は SimaiAnalyze.analyze() の結果。動画を動かす・繰り返す・光らせるのは content.js に頼む。
// YouTube は Trusted Types を使うので、innerHTML は使わずに要素を組み立てる。
(function (root) {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  const MARK = { rule: '●', est: '◐', manual: '✎' };
  const MARK_TITLE = { rule: 'ルールで判定（譜面だけで決まる）', est: '目安（手の割り当ての見当などを使う。外れることがある）', manual: '手で付ける（自動では判定しない）' };

  function el(tag, props, children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of children || []) if (c != null) e.append(c);
    return e;
  }

  function svg(tag, attrs, children) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, String(v));
    }
    for (const c of children || []) e.append(c);
    return e;
  }

  const fmtTime = (s) => { const v = Math.max(0, Math.floor(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
  const measureText = (h) => (h.whole ? '全体' : h.m1 > h.measure ? `${h.measure}〜${h.m1}` : String(h.measure));
  // 選んだタグの欄では、同じ小節に何か所もあるので拍まで出す（63:2.5 = 63 小節の 2.5 拍目）
  const placeText = (h) => {
    if (h.whole) return '全体';
    const n = h.notes.find((x) => Math.abs(x.time - h.t0) < 1e-6) || h.notes[0];
    const b = n && n.beatInMeasure != null ? Math.round((n.beatInMeasure + 1) * 100) / 100 : null;
    return b == null ? measureText(h) : `${h.measure}:${b}`;
  };
  // 一覧の行では、同じ小節は 1 つにまとめる
  const uniqueMeasures = (hits) => [...new Map(hits.map((h) => [measureText(h), h])).values()];

  class AnalysisView {
    // actions: { seek(t, lead, hit), loop(hit | null), glow(notes | null), setManual(ids), setPicked(ids), togglePlay(), stepMeasure(d), setRate(r) }
    // t は譜面の秒（first なし）。lead はその何秒前へ動かすか（省くと 1 秒前）。hit は飛ぶ先のタグの場所（あれば）
    // opts: { video: 動画と合わせて使うか（false なら再生の操作・繰り返す・光らせるを出さない）,
    //         seek: 場所へ飛べるか（動画なしでも、ページの再生位置を動かせるとき true）, seekHint: 帯に出す説明 }
    constructor(actions, opts) {
      this.actions = actions;
      this.video = !opts || opts.video !== false;
      this.canSeek = this.video || !!(opts && opts.seek);
      this.seekHint = (opts && opts.seekHint) || '押す・ドラッグすると、その秒へ動画を動かす';
      this.picked = new Set(); // タグのリクエストに入れるタグの id
      this.official = null; // 公式のノーツの数 { notes, label }。分からなければ null
      this.result = null;
      this.filter = 'all'; // all: すべて / hit: 当たりだけ
      this.axis = null; // 押した軸の id
      this.selected = null; // 選んだタグの id
      this.hitIndex = 0;
      this.looping = false;
      this.glowing = false;
      this.manual = new Set();

      this.emptyText = (opts && opts.emptyText) || '② で譜面を読み込むと、ここに分析が出ます';
      this.levelLabel = '譜面定数（OTOGE DB）';
      this.info = el('div', { class: 'simai-a-info', text: this.emptyText });
      this.message = el('div', { class: 'simai-p-hint' });
      this.radar = svg('svg', { viewBox: '0 0 320 150', width: 320, height: 150, class: 'simai-a-radar' });
      this.summary = el('div', { class: 'simai-a-summary' });
      this.countBox = el('div', { class: 'simai-a-counts' });
      this.requestBox = el('div', { class: 'simai-a-request' });
      this.now = null; // 動画のいまの場所 { t, measure, beat, playing, rate }。first がないと null
      this.buildPlayer();
      this.filters = el('div', { class: 'simai-p-row simai-a-filters' });
      this.selectedBox = el('div', { class: 'simai-a-selected' });
      this.list = el('div', { class: 'simai-a-list' });
      this.legend = el('div', { class: 'simai-a-legend', text: '● ルールで判定　◐ 目安（外れることがある）　✎ 手で付ける' });

      this.root = el('div', { class: 'simai-p-body simai-a-body' }, [
        this.info,
        this.message,
        el('div', { class: 'simai-a-top' }, [this.radar, this.summary]),
        this.countBox,
        this.player,
        this.requestBox,
        this.filters,
        this.selectedBox,
        this.list,
        this.legend,
      ]);
      this.render();
    }

    // result: analyze() の結果か null。info: { title, level, levelLabel（定数をどこから取ったか） }
    setResult(result, info) {
      const same = this.result && result && this.result.total === result.total;
      this.result = result;
      this.info.textContent = !result ? this.emptyText
        : `${info && info.title ? `${info.title}　` : ''}${result.total} ノーツ・${Math.round(result.dur)} 秒`;
      if (!same) { this.selected = null; this.hitIndex = 0; this.stopLoop(); this.stopGlow(); }
      else if (this.glowing) this.startGlow();
      this.level = info && info.level;
      if (info && info.levelLabel) this.levelLabel = info.levelLabel;
      this.render();
    }

    setManual(ids) {
      this.manual = new Set(ids || []);
      this.renderList();
    }

    // タグのリクエストに入れるタグ（保存しておいた物を戻すとき）
    setPicked(ids) {
      this.picked = new Set(ids || []);
      this.renderRequest();
      this.renderList();
      this.renderSelected();
    }

    // 公式のノーツの数（OTOGE DB）。notes: { total, tap, hold, slide, touch, break } か null。label: どの譜面の数か
    setOfficial(notes, label) {
      this.official = notes ? { notes, label: label || '' } : null;
      this.renderCounts();
    }

    togglePick(id) {
      if (this.picked.has(id)) this.picked.delete(id); else this.picked.add(id);
      this.pickChanged();
    }

    pickChanged() {
      if (this.actions.setPicked) this.actions.setPicked([...this.picked]);
      this.renderRequest();
      this.renderList();
      this.renderSelected();
    }

    requestText() {
      return this.result ? root.SimaiPageChart.requestText(this.result.tags, [...this.picked]) : '';
    }

    // ---- タグのリクエスト用 ----
    // 選んだタグを、maiノーツの「タグをリクエスト」に貼れる文字にしてコピーする。送るのは自分で
    renderRequest() {
      const r = this.result;
      this.requestBox.hidden = !r;
      if (!r) { this.requestBox.replaceChildren(); return; }
      const text = this.requestText();
      this.requestOut = el('div', { class: 'simai-a-request-out', text: text || 'まだ選んでいません。一覧の □ を押すと選べます' });
      const copy = () => {
        const t = this.requestText();
        if (!t) { this.requestOut.textContent = '選んだタグがありません'; return; }
        const done = () => { this.requestOut.textContent = `${t}（コピーしました）`; };
        const fallback = () => {
          // コピーできないときは、文字を選んだ状態にして Ctrl+C を待つ
          this.requestOut.textContent = t;
          const sel = getSelection(), rg = document.createRange();
          rg.selectNodeContents(this.requestOut); sel.removeAllRanges(); sel.addRange(rg);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback);
        else fallback();
      };
      this.requestBox.replaceChildren(
        el('div', { class: 'simai-a-between simai-p-row' }, [
          el('b', { text: 'タグのリクエストに使う' }),
          el('span', { class: 'simai-a-small', text: `${this.picked.size} 個を選択` }),
        ]),
        this.requestOut,
        el('div', { class: 'simai-p-row' }, [
          el('button', { text: '当たりを全部選ぶ', title: '自動で当たったタグと、手で付けたタグを全部選ぶ', onclick: () => { for (const t of r.tags) if (this.isHit(t)) this.picked.add(t.id); this.pickChanged(); } }),
          el('button', { text: '選択を外す', onclick: () => { this.picked.clear(); this.pickChanged(); } }),
          el('button', { class: 'simai-a-copy', text: 'コピー', title: '選んだタグの名前を「、」でつないでコピーする', onclick: copy }),
        ]),
        el('div', { class: 'simai-a-small', text: '当たりは目安です。譜面を見て、合っているものだけ選んでください。リクエストを送るのは、maiノーツの「タグをリクエスト」から自分で行います。' }),
      );
    }

    // ---- ノーツの数を公式と見比べる ----
    renderCounts() {
      const r = this.result;
      this.countBox.hidden = !r || !r.counts;
      if (this.countBox.hidden) { this.countBox.replaceChildren(); return; }
      const KINDS = [['total', '総数'], ['tap', 'TAP'], ['hold', 'HOLD'], ['slide', 'SLIDE'], ['touch', 'TOUCH'], ['break', 'BREAK']];
      const off = this.official && this.official.notes;
      const diffs = off ? KINDS.filter(([k]) => off[k] != null && off[k] !== r.counts[k]) : [];
      const head = !off ? '公式の数は分かりません（OTOGE DB で曲が見つかったときに比べます）'
        : diffs.length ? `公式と ${diffs.length} か所ちがいます。この simai は公式の譜面と違うかもしれません`
          : '公式のノーツの数と全部合っています';
      const cell = (k) => {
        const mine = r.counts[k];
        if (!off || off[k] == null) return el('td', { text: String(mine) });
        const d = mine - off[k];
        return el('td', { class: d ? 'simai-a-ng' : 'simai-a-ok', title: `公式 ${off[k]}`, text: d ? `${mine}（${d > 0 ? '+' : ''}${d}）` : String(mine) });
      };
      this.countBox.replaceChildren(
        el('div', { class: `simai-a-small${diffs.length ? ' simai-a-ng' : ''}`, text: head, title: this.official ? this.official.label : '' }),
        el('table', { class: 'simai-a-ctable' }, [
          el('tr', {}, KINDS.map(([, n]) => el('th', { text: n }))),
          el('tr', {}, KINDS.map(([k]) => cell(k))),
        ]),
      );
    }

    setMessage(text) {
      this.message.textContent = text || '';
    }

    tag(id) {
      return this.result && this.result.tags.find((t) => t.id === id);
    }

    isHit(t) {
      return t.mode === 'manual' ? this.manual.has(t.id) : t.hit;
    }

    render() {
      this.renderRadar();
      this.renderCounts();
      this.renderDensity();
      this.renderRequest();
      this.renderFilters();
      this.renderSelected();
      this.renderList();
    }

    renderRadar() {
      const r = this.result;
      const cx = 160, cy = 76, R = 52; // 横いっぱい（viewBox 320）にして、左右の軸の文字が切れないように
      const pt = (k, v) => { const a = ((-90 + 60 * k) * Math.PI) / 180; return [cx + R * v * Math.cos(a), cy + R * v * Math.sin(a)]; };
      const poly = (v) => [0, 1, 2, 3, 4, 5].map((k) => pt(k, typeof v === 'number' ? v : v[k]).map((x) => x.toFixed(1)).join(',')).join(' ');
      const kids = [
        svg('polygon', { points: poly(1), class: 'simai-a-grid' }),
        svg('polygon', { points: poly(0.5), class: 'simai-a-grid' }),
      ];
      for (let k = 0; k < 6; k++) { const [x, y] = pt(k, 1); kids.push(svg('line', { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1), class: 'simai-a-grid' })); }
      const axes = r ? r.axes : root.SimaiAnalyze.AXES.map((a) => Object.assign({ value: 0 }, a));
      if (r) kids.push(svg('polygon', { points: poly(axes.map((a) => Math.max(0.03, a.value / 100))), class: 'simai-a-shape' }));
      axes.forEach((a, k) => {
        // 上と下の軸は真ん中寄せ、左右の軸は外へ向けて寄せる（はみ出さないように）
        const [x, y] = pt(k, k % 3 === 0 ? 1.2 : 1.12);
        const anchor = k % 3 === 0 ? 'middle' : k < 3 ? 'start' : 'end';
        const on = this.axis === a.id;
        kids.push(svg('text', {
          x: x.toFixed(1), y: (y + 4).toFixed(1), 'text-anchor': anchor, class: `simai-a-axis${on ? ' simai-a-on' : ''}`,
          text: r ? `${a.name} ${a.value}` : a.name,
          onclick: () => { this.axis = on ? null : a.id; this.renderFilters(); this.renderRadar(); this.renderList(); },
        }, [svg('title', { text: `${a.name}: ${a.tags.map((id) => (this.tag(id) || {}).name).filter(Boolean).join('・')}。押すとこの分類のタグだけを出す` })]));
      });
      this.radar.replaceChildren(...kids);

      if (!r) { this.summary.replaceChildren(); return; }
      const auto = r.tags.filter((t) => t.mode !== 'manual');
      const hit = r.tags.filter((t) => this.isHit(t)).length;
      this.summary.replaceChildren(
        el('div', { title: `自動で判定 ${auto.length}・手で付ける ${r.tags.length - auto.length}` }, [
          el('div', { class: 'simai-a-label', text: '当たったタグ' }),
          el('div', { class: 'simai-a-big' }, [String(hit), el('span', { class: 'simai-a-small', text: ` / ${r.tags.length}` })]),
        ]),
        el('div', {}, [
          el('div', { class: 'simai-a-label', text: this.levelLabel }),
          el('div', { class: 'simai-a-big', text: this.level ? String(this.level) : '—' }),
        ]),
        el('div', {}, [
          el('div', { class: 'simai-a-label', text: '一番混む 1 秒' }),
          el('div', { class: 'simai-a-big', text: `${r.peak}` }),
        ]),
      );
    }

    // ---- 再生の帯 ----
    // 1 秒ごとのノーツ数を種類ごとに色分けして積み、いまの場所を縦線で出す。押す・ドラッグでその秒へ。
    // 帯の上の橙は混む所、下の線は選んだタグの場所。文字がゆがまないよう、目盛りと縦線は SVG の外（HTML）で置く。
    buildPlayer() {
      this.density = svg('svg', { viewBox: '0 0 330 40', preserveAspectRatio: 'none', class: 'simai-a-density' });
      this.ticks = el('div', { class: 'simai-a-ticks' });
      this.head = el('div', { class: 'simai-a-head' }, [el('span', { class: 'simai-a-head-t' })]);
      this.head.hidden = true;
      this.track = el('div', { class: `simai-a-track${this.canSeek ? '' : ' simai-a-noseek'}`, title: this.canSeek ? this.seekHint : '1 秒ごとのノーツ数' }, [this.ticks, this.density, this.head]);
      this.track.addEventListener('pointerdown', (ev) => this.onScrub(ev));
      const dot = (cls, text) => el('span', {}, [el('span', { class: `simai-a-dot ${cls}` }), text]);
      const legend = el('div', { class: 'simai-a-plegend' }, [
        dot('simai-a-c-tap', 'タップ'), dot('simai-a-c-hold', 'ホールド'), dot('simai-a-c-slide', 'スライド'), dot('simai-a-c-touch', 'タッチ'), dot('simai-a-c-brk', 'BREAK'),
        dot('simai-a-c-peak', '混む所'), dot('simai-a-c-mark', '選んだタグ'),
      ]);
      const btn = (text, title, fn, cls) => el('button', { class: `simai-a-pbtn${cls ? ` ${cls}` : ''}`, text, title, onclick: fn });
      this.playBtn = btn('▶', '再生 / 一時停止', () => this.actions.togglePlay(), 'simai-a-play');
      this.rateBtn = btn('1x', '再生の速さ（押すたびに 1 → 0.75 → 0.5）', () => {
        const rates = [1, 0.75, 0.5];
        const i = rates.indexOf(this.now ? this.now.rate : 1);
        this.actions.setRate(rates[(i + 1) % rates.length]);
      });
      this.clock = el('span', { class: 'simai-a-clock', text: '—' });
      this.controls = el('div', { class: 'simai-a-controls' }, [
        btn('⏮', '譜面の最初へ', () => this.actions.seek(this.result ? this.result.start : 0, 1)),
        btn('◀', '前の小節へ（小節の途中なら、その小節の頭へ）', () => this.actions.stepMeasure(-1)),
        this.playBtn,
        btn('▶|', '次の小節へ', () => this.actions.stepMeasure(1)),
        this.rateBtn,
        this.clock,
      ]);
      this.controls.hidden = !this.video; // 動画がないページでは、再生の操作はそのページの物を使う
      this.player = el('div', { class: 'simai-a-player' }, [this.track, legend, this.controls]);
    }

    renderDensity() {
      const r = this.result;
      this.player.hidden = !r || !r.density.length;
      if (this.player.hidden) { this.density.replaceChildren(); this.ticks.replaceChildren(); this.rest = null; return; }
      const W = 330, top = 4, H = 28, n = r.density.length, bw = W / n, peak = Math.max(1, r.peak);
      const kids = [];
      const order = ['brk', 'touch', 'slide', 'hold', 'tap']; // 下から積む順
      r.density.forEach((d, i) => {
        const x = (i * bw).toFixed(2), w = Math.max(0.5, bw - 0.4).toFixed(2);
        let y = top + H;
        for (const k of order) {
          const c = d.by ? d.by[k] : k === 'tap' ? d.n : 0;
          if (!c) continue;
          const h = (H * c) / peak;
          y -= h;
          kids.push(svg('rect', { x, y: y.toFixed(2), width: w, height: h.toFixed(2), class: `simai-a-c-${k}` }));
        }
        if (d.n >= r.peak * 0.85) kids.push(svg('rect', { x, y: 0, width: w, height: 2.5, class: 'simai-a-c-peak' }));
      });
      // まだ再生していない所を少し暗く（幅は renderNow で変える）
      this.rest = svg('rect', { x: 0, y: 0, width: 0, height: top + H, class: 'simai-a-rest-shade' });
      kids.push(this.rest);
      const t = this.selected && this.tag(this.selected);
      if (t) {
        t.hits.forEach((h, i) => {
          if (h.whole) return;
          kids.push(svg('rect', { x: this.xOf(h.t0).toFixed(2), y: 35, width: Math.max(2, this.xOf(h.t1) - this.xOf(h.t0)).toFixed(2), height: 4, class: i === this.hitIndex ? 'simai-a-mark simai-a-on' : 'simai-a-mark' }));
        });
      }
      this.density.replaceChildren(...kids);

      // 目盛り: 長さに合わせて 10 / 15 / 30 秒ごと
      const step = r.dur > 120 ? 30 : r.dur > 45 ? 15 : 10;
      const t0 = r.density[0].t, t1 = t0 + n;
      const marks = [];
      for (let s = Math.ceil(Math.max(0, t0) / step) * step; s < t1; s += step) {
        const m = el('span', { class: 'simai-a-tick', text: fmtTime(s) });
        m.style.left = `${(this.xOf(s) / W) * 100}%`;
        marks.push(m);
      }
      this.ticks.replaceChildren(...marks);
      this.renderNow();
    }

    // 譜面の秒 → 帯の x（0〜330）
    xOf(s) {
      const r = this.result;
      return ((s - r.density[0].t) / r.density.length) * 330;
    }

    tOfClientX(clientX) {
      const r = this.result;
      const b = this.track.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (clientX - b.left) / b.width));
      return r.density[0].t + f * r.density.length;
    }

    // 押した所へ。そのままドラッグすると指についていく（動画を動かすのはコマごとに 1 回まで）
    onScrub(ev) {
      const r = this.result;
      if (!this.canSeek || !r || !r.density.length || ev.button !== 0) return;
      ev.preventDefault();
      try { this.track.setPointerCapture(ev.pointerId); } catch (e) { /* 取れなくても動く */ }
      let pending = null, raf = 0;
      const go = (x) => {
        pending = this.tOfClientX(x);
        if (this.now) this.showHeadAt(pending); // 動画より先に縦線を動かす
        if (raf) return;
        raf = requestAnimationFrame(() => { raf = 0; this.actions.seek(pending, 0); });
      };
      const move = (e) => go(e.clientX);
      const up = () => {
        this.track.removeEventListener('pointermove', move);
        this.track.removeEventListener('pointerup', up);
        this.track.removeEventListener('pointercancel', up);
        this.scrubbing = false;
      };
      this.scrubbing = true;
      this.track.addEventListener('pointermove', move);
      this.track.addEventListener('pointerup', up);
      this.track.addEventListener('pointercancel', up);
      go(ev.clientX);
    }

    // content.js から: 動画のいまの場所 { t, measure, beat, playing, rate }。first がないときは t が null
    setNow(now) {
      this.now = now;
      this.renderNow();
    }

    showHeadAt(t) {
      const r = this.result;
      if (!r || !r.density.length) return;
      const x = Math.min(330, Math.max(0, this.xOf(t)));
      this.head.hidden = false;
      this.head.style.left = `${(x / 330) * 100}%`;
      this.head.firstChild.textContent = fmtTime(t);
      if (this.rest) { this.rest.setAttribute('x', x.toFixed(2)); this.rest.setAttribute('width', (330 - x).toFixed(2)); }
    }

    renderNow() {
      const r = this.result, now = this.now;
      if (!this.video) return; // 動画がないので、いまの場所の線は出さない
      this.playBtn.textContent = now && now.playing ? '❚❚' : '▶';
      this.rateBtn.textContent = `${now && now.rate ? now.rate : 1}x`;
      if (!r || !r.density.length) return;
      if (!now || now.t == null) {
        this.head.hidden = true;
        if (this.rest) this.rest.setAttribute('width', '0');
        this.clock.textContent = '④ で最初のノーツを決めると、いまの場所が出ます';
        return;
      }
      if (!this.scrubbing) this.showHeadAt(now.t);
      this.clock.textContent = `${fmtTime(now.t)} / ${fmtTime(r.end)}・${now.measure}小節${Math.floor(now.beat)}拍`;
    }

    renderFilters() {
      const chip = (text, on, onclick, title) => el('button', { class: `simai-a-chip${on ? ' simai-a-on' : ''}`, text, onclick, title: title || '' });
      const kids = [
        chip('すべて', this.filter === 'all', () => { this.filter = 'all'; this.renderFilters(); this.renderList(); }),
        chip('当たりだけ', this.filter === 'hit', () => { this.filter = 'hit'; this.renderFilters(); this.renderList(); }),
      ];
      const ax = this.axis && root.SimaiAnalyze.AXES.find((a) => a.id === this.axis);
      if (ax) kids.push(chip(`${ax.name} ×`, true, () => { this.axis = null; this.renderFilters(); this.renderRadar(); this.renderList(); }, '軸のしぼりこみを外す'));
      this.filters.replaceChildren(...kids);
    }

    select(id, index) {
      if (this.selected !== id) { this.stopLoop(); }
      this.selected = id;
      this.hitIndex = index || 0;
      const t = this.tag(id);
      if (this.glowing) this.startGlow();
      this.renderSelected();
      this.renderDensity();
      this.renderList();
      const h = t && t.hits[this.hitIndex];
      if (h && !h.whole) this.goTo(h);
    }

    goTo(h) {
      if (!this.canSeek) return;
      this.actions.seek(h.t0, undefined, h);
      if (this.looping) this.actions.loop(h);
    }

    move(d) {
      const t = this.tag(this.selected);
      const hits = t ? t.hits.filter((h) => !h.whole) : [];
      if (!hits.length) return;
      this.hitIndex = (this.hitIndex + d + hits.length) % hits.length;
      this.goTo(hits[this.hitIndex]);
      this.renderSelected();
      this.renderDensity();
    }

    stopLoop() {
      if (this.looping) this.actions.loop(null);
      this.looping = false;
    }

    startGlow() {
      const t = this.tag(this.selected);
      this.actions.glow(t ? t.hits.flatMap((h) => (h.whole ? [] : h.notes)) : null);
    }

    stopGlow() {
      if (this.glowing) this.actions.glow(null);
      this.glowing = false;
    }

    renderSelected() {
      const t = this.selected && this.tag(this.selected);
      this.selectedBox.hidden = !t;
      if (!t) { this.selectedBox.replaceChildren(); return; }
      const hits = t.hits.filter((h) => !h.whole);
      const whole = t.hits.some((h) => h.whole);
      const chips = hits.slice(0, 40).map((h, i) => el('button', {
        class: `simai-a-chip${i === this.hitIndex ? ' simai-a-on' : ''}`, text: placeText(h), title: `${h.measure} 小節・譜面の ${h.t0.toFixed(2)} 秒から`,
        onclick: () => { this.hitIndex = i; this.goTo(h); this.renderSelected(); this.renderDensity(); },
      }));
      if (hits.length > 40) chips.push(el('span', { class: 'simai-a-small', text: `ほか ${hits.length - 40} か所` }));
      const loopBtn = el('button', {
        text: this.looping ? '■ 繰り返しをやめる' : '繰り返す', title: '選んでいる場所を、動画で繰り返し再生する',
        onclick: () => {
          if (this.looping) { this.stopLoop(); } else if (hits[this.hitIndex]) { this.looping = true; this.goTo(hits[this.hitIndex]); }
          this.renderSelected();
        },
      });
      const glowBtn = el('button', {
        text: this.glowing ? '光らせない' : '光らせる', title: 'このタグに当たったノーツを、重ね表示で点線の輪で囲む',
        onclick: () => { if (this.glowing) this.stopGlow(); else { this.glowing = true; this.startGlow(); } this.renderSelected(); },
      });
      const count = t.mode === 'manual' ? (this.manual.has(t.id) ? '付けた' : '付けていない') : whole ? '譜面全体' : `${hits.length} か所`;
      this.selectedBox.replaceChildren(...[
        el('div', { class: 'simai-p-row simai-a-between' }, [
          el('span', {}, [el('span', { class: `simai-a-m simai-a-${t.mode}`, text: MARK[t.mode], title: MARK_TITLE[t.mode] }), el('b', { text: t.name })]),
          el('span', { class: 'simai-a-count', text: count }),
        ]),
        t.note ? el('div', { class: 'simai-a-small', text: t.note }) : null,
        hits.length ? el('div', { class: 'simai-a-chips' }, chips) : null,
        hits.length && this.canSeek ? el('div', { class: 'simai-p-row' }, [
          this.video ? loopBtn : null, this.video ? glowBtn : null,
          el('button', { text: '前', onclick: () => this.move(-1) }),
          el('button', { text: '次', onclick: () => this.move(1) }),
        ].filter(Boolean)) : null,
        el('div', { class: 'simai-p-row' }, [
          t.mode === 'manual' ? el('button', { text: this.manual.has(t.id) ? 'このタグを外す' : 'このタグを付ける', onclick: () => this.toggleManual(t.id) }) : null,
          el('button', {
            class: this.picked.has(t.id) ? 'simai-a-picked-btn' : '',
            text: this.picked.has(t.id) ? '☑ リクエストに入れた' : '☐ リクエストに入れる',
            title: 'タグのリクエスト用の文字に、このタグを入れる / 外す',
            onclick: () => this.togglePick(t.id),
          }),
        ].filter(Boolean)),
        !hits.length && !whole && t.mode !== 'manual' ? el('div', { class: 'simai-a-small', text: 'この譜面では見つかりませんでした' }) : null,
        hits.length && hits.length < t.min ? el('div', { class: 'simai-a-small', text: `${t.min} か所以上で当たりにしています` }) : null,
      ].filter(Boolean));
    }

    toggleManual(id) {
      if (this.manual.has(id)) this.manual.delete(id); else this.manual.add(id);
      this.actions.setManual([...this.manual]);
      this.renderSelected();
      this.renderRadar();
      this.renderList();
    }

    // 一覧の行・灰色のチップの頭に付ける □ / ☑。押すとリクエストに入れる / 外す（行を選ぶのとは別）
    pickBox(t) {
      const on = this.picked.has(t.id);
      return el('span', {
        class: `simai-a-pick${on ? ' simai-a-on' : ''}`, text: on ? '☑' : '☐', title: on ? 'リクエストから外す' : 'リクエストに入れる',
        onclick: (ev) => { ev.stopPropagation(); this.togglePick(t.id); },
      });
    }

    renderList() {
      const r = this.result;
      if (!r) { this.list.replaceChildren(); return; }
      const ax = this.axis && root.SimaiAnalyze.AXES.find((a) => a.id === this.axis);
      const kids = [];
      for (const cat of root.SimaiAnalyze.CATS) {
        let tags = r.tags.filter((t) => t.cat === cat);
        if (ax) tags = tags.filter((t) => ax.tags.includes(t.id));
        if (!tags.length) continue;
        const hit = tags.filter((t) => this.isHit(t));
        const rest = tags.filter((t) => !this.isHit(t));
        if (this.filter === 'hit' && !hit.length) continue;
        kids.push(el('div', { class: 'simai-a-cat' }, [el('span', { text: cat }), el('span', { text: `${hit.length} / ${tags.length}` })]));
        for (const t of hit) {
          const hs = t.hits.filter((h) => !h.whole);
          const right = t.mode === 'manual' ? [el('span', { class: 'simai-a-small', text: '付けた' })]
            : hs.length ? (() => {
              const ms = uniqueMeasures(hs);
              return [...ms.slice(0, 3).map((h) => el('span', { class: 'simai-a-chip simai-a-static', text: measureText(h) })), ms.length > 3 ? el('span', { class: 'simai-a-small', text: `+${ms.length - 3}小節` }) : null, el('span', { class: 'simai-a-count', text: String(hs.length) })];
            })()
              : [el('span', { class: 'simai-a-small', text: '全体' })];
          kids.push(el('div', { class: `simai-a-row${this.selected === t.id ? ' simai-a-on' : ''}`, onclick: () => this.select(t.id), title: t.note || '' }, [
            el('span', {}, [this.pickBox(t), el('span', { class: `simai-a-m simai-a-${t.mode}`, text: MARK[t.mode], title: MARK_TITLE[t.mode] }), t.name]),
            el('span', { class: 'simai-a-right' }, right),
          ]));
        }
        if (rest.length && this.filter !== 'hit') {
          kids.push(el('div', { class: 'simai-a-rest' }, rest.map((t) => el('button', {
            class: `simai-a-chip simai-a-off${t.mode === 'manual' ? ' simai-a-dashed' : ''}${this.selected === t.id ? ' simai-a-on' : ''}${this.picked.has(t.id) ? ' simai-a-picked' : ''}`,
            title: t.mode === 'manual' ? '押して選ぶと、手で付けられます' : t.hits.length ? `${t.hits.length} か所あるが、${t.min} か所未満なので当たりにしていません` : (t.note || 'この譜面では見つかりませんでした'),
            onclick: () => this.select(t.id),
          }, [this.pickBox(t), el('span', { class: `simai-a-m simai-a-${t.mode}`, text: MARK[t.mode] }), t.name]))));
        }
      }
      this.list.replaceChildren(...kids);
    }
  }

  root.SimaiAnalysisPanel = { AnalysisView };
})(globalThis);
