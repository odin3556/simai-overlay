// maiノーツ・simai wiki のページで、分析タブだけを出す（動画なし）。
// ページの simai を読んで分析し、タグのリクエストに貼る文字を作る。リクエストを送るのは自分で行う。
// 右下の「譜面を分析」ボタンか、拡張機能のアイコンで開く / 閉じる。
(function (root) {
  'use strict';

  const P = root.SimaiPages;
  if (!P || !P.site()) return;
  const PC = root.SimaiPageChart;
  const SDB = root.SimaiSongDB;
  const { parse } = root.SimaiParse;
  const { buildTimeline, positionAt } = root.SimaiTiming;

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

  // 選んだタグは、ページと難易度ごとに chrome.storage に保存する（外へは送らない）
  const store = {
    async get(key) {
      if (!root.chrome || !chrome.storage) return null;
      return (await chrome.storage.local.get(key))[key] || null;
    },
    async set(key, value) {
      if (!root.chrome || !chrome.storage) return;
      await chrome.storage.local.set({ [key]: value });
    },
  };

  const S = {
    site: P.site(),
    page: null, // P.read() の結果
    chartKey: null, // 選んでいる難易度（simai wiki のとき）
    timeline: null,
    level: null, // 定数（maiノーツはページから、simai wiki は OTOGE DB から）
    levelFrom: '',
    songs: null, // OTOGE DB の曲の一覧（しまってあれば）
    open: false,
  };

  const view = new root.SimaiAnalysisPanel.AnalysisView({
    // maiノーツは再生位置を小節で動かせる（simai wiki は動かす物がない）
    seek: (t, lead, hit) => {
      if (S.site !== 'mainotes' || !S.timeline) return;
      const m = hit ? hit.measure : positionAt(S.timeline.tempoMap, Math.max(0, t)).measure;
      if (!P.seekMaiNotes(m - 1)) view.setMessage('maiノーツの再生位置を動かせませんでした（ページの作りが変わったかもしれません）');
    },
    loop: () => {},
    glow: () => {},
    setManual: (ids) => save({ manual: ids }),
    setPicked: (ids) => save({ picked: ids }),
  }, {
    video: false,
    seek: S.site === 'mainotes',
    seekHint: '押すと、maiノーツの再生位置をその小節へ動かす',
    emptyText: S.site === 'mainotes' ? '「simai 譜面データ」の欄が空です。譜面が出てから「読み直す」を押してください' : 'このページに simai の譜面が見つかりませんでした',
  });

  // ---- 画面 ----
  const chartSelect = el('select', { class: 'simai-page-select', title: '分析する難易度', onchange: () => { S.chartKey = chartSelect.value; analyzeChart(); } });
  const dbRow = el('div', { class: 'simai-p-row simai-page-db' });
  const header = el('div', { class: 'simai-p-head' }, [
    el('span', { text: '譜面の分析（simai overlay）' }),
    el('span', {}, [
      el('button', { class: 'simai-p-x', title: 'ページの simai をもう一度読む', text: '↻', onclick: () => readPage() }),
      el('button', { class: 'simai-p-x', title: '閉じる', text: '×', onclick: () => setOpen(false) }),
    ]),
  ]);
  const panelRoot = el('div', { class: 'simai-panel simai-page-panel' }, [
    el('div', { class: 'simai-p-top' }, [header, el('div', { class: 'simai-p-row simai-page-bar' }, [chartSelect, dbRow])]),
    view.root,
  ]);
  const launcher = el('button', { class: 'simai-page-launch', text: '譜面を分析', title: 'このページの simai から、タグの候補とレーダーを出す（simai overlay）', onclick: () => setOpen(true) });

  // 見出しを持って動かせる
  (function draggable() {
    let start = null;
    header.addEventListener('pointerdown', (ev) => {
      if (ev.target.tagName === 'BUTTON') return;
      const r = panelRoot.getBoundingClientRect();
      start = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      header.setPointerCapture(ev.pointerId);
    });
    header.addEventListener('pointermove', (ev) => {
      if (!start) return;
      Object.assign(panelRoot.style, { left: `${ev.clientX - start.x}px`, top: `${ev.clientY - start.y}px`, right: 'auto' });
    });
    header.addEventListener('pointerup', () => { start = null; });
  })();

  function setOpen(on) {
    S.open = on;
    if (on) {
      if (!panelRoot.isConnected) document.body.append(panelRoot);
      panelRoot.hidden = false;
      launcher.hidden = true;
      readPage(); // maiノーツは譜面をあとから読み込むので、開くたびに読み直す
    } else {
      panelRoot.hidden = true;
      launcher.hidden = false;
    }
  }

  // ---- 読む・分析する ----
  function readPage() {
    S.page = P.read();
    const charts = S.page ? S.page.charts : [];
    chartSelect.replaceChildren(...charts.map((c) => el('option', { value: c.key, text: c.label })));
    chartSelect.hidden = charts.length < 2;
    if (!charts.some((c) => c.key === S.chartKey)) {
      // simai wiki は MASTER を先に選ぶ（なければ一番下の見出し）
      const pref = charts.find((c) => c.key === 'mas') || charts[charts.length - 1];
      S.chartKey = pref ? pref.key : null;
    }
    if (S.chartKey) chartSelect.value = S.chartKey;
    analyzeChart();
  }

  function currentChart() {
    return S.page && S.page.charts.find((c) => c.key === S.chartKey);
  }

  function storageKey() {
    return `page:${location.hostname}${location.pathname}:${S.chartKey || ''}`;
  }

  async function save(part) {
    const key = storageKey();
    const v = (await store.get(key)) || {};
    await store.set(key, Object.assign(v, part));
  }

  async function analyzeChart() {
    const chart = currentChart();
    view.setMessage('');
    if (!chart) {
      S.timeline = null;
      view.setResult(null, null);
      view.setOfficial(null);
      return;
    }
    let parsed;
    try {
      parsed = parse(chart.simai);
      S.timeline = buildTimeline(parsed);
    } catch (e) {
      S.timeline = null;
      view.setResult(null, null);
      view.setMessage(`simai を読めませんでした（${e.message || e}）`);
      return;
    }
    if (!S.timeline.events.length) {
      view.setResult(null, null);
      view.setMessage('ノーツが見つかりませんでした');
      return;
    }
    S.level = S.page.level;
    S.levelFrom = S.page.level != null ? '譜面定数（maiノーツ）' : '譜面定数（OTOGE DB）';
    const run = () => {
      const res = root.SimaiAnalyze.analyze(S.timeline, parsed.bpmEvents, { level: S.level });
      const title = `${S.page.title}${chart.key === 'page' ? '' : ` ${chart.label}`}`;
      view.setResult(res, { title, level: S.level, levelLabel: S.levelFrom });
      return res;
    };
    const res = run();
    const saved = (await store.get(storageKey())) || {};
    view.setManual(Array.isArray(saved.manual) ? saved.manual : []);
    view.setPicked(Array.isArray(saved.picked) ? saved.picked : []);
    await findOfficial(chart, res, false);
    // simai wiki はページに定数がないので、OTOGE DB で見つかったら、その定数でもう一度（スコア難に使う）
    if (S.level == null && S.officialLevel != null) { S.level = S.officialLevel; run(); }
  }

  // ---- 公式のノーツの数（OTOGE DB）----
  // しまってある曲の一覧があればすぐ使う。なければボタンを出し、押したときだけ読みに行く
  async function findOfficial(chart, res, fetchNow) {
    S.officialLevel = null;
    dbRow.replaceChildren();
    const songs = await songDb(!fetchNow);
    if (!songs) {
      view.setOfficial(null);
      dbRow.replaceChildren(el('button', {
        text: 'OTOGE DB で公式の数を見る', title: '曲の情報（OTOGE DB の music-ex.json）を読みに行き、公式のノーツの数と見比べる。送るのはファイルを取りに行く要求だけ',
        onclick: () => findOfficial(chart, res, true).then(() => { if (S.level == null && S.officialLevel != null) analyzeChart(); }),
      }));
      return;
    }
    const want = SDB.normalize(S.page.title);
    const song = SDB.search(songs, S.page.title, 10).find((s) => SDB.normalize(s.title) === want);
    const picked = song ? PC.pickChart(SDB.charts(song), { diff: chart.diff, levI: S.page.level, total: res.counts.total }) : null;
    if (!picked) {
      view.setOfficial(null);
      dbRow.replaceChildren(el('span', { class: 'simai-a-small', text: song ? 'OTOGE DB でこの譜面が分かりませんでした' : `OTOGE DB で「${S.page.title}」が見つかりませんでした` }));
      return;
    }
    S.officialLevel = Number(picked.levI) > 0 ? Number(picked.levI) : null;
    view.setOfficial(picked.notes.total != null ? picked.notes : null, `OTOGE DB の ${picked.name} ${picked.lev}`);
    dbRow.replaceChildren(el('span', { class: 'simai-a-small', text: `公式: ${picked.name} ${picked.lev}${picked.designer ? `・${picked.designer}` : ''}` }));
  }

  async function songDb(cacheOnly) {
    if (S.songs) return S.songs;
    if (!root.chrome || !chrome.runtime) return null;
    const res = await chrome.runtime.sendMessage({ type: 'songdb', cacheOnly }).catch(() => null);
    if (!res || res.error) return null;
    S.songs = res.songs;
    return S.songs;
  }

  document.body.append(launcher);
  if (root.chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'toggle') setOpen(!S.open);
    });
  }

  root.SimaiPageApp = { state: S, view, readPage, setOpen };
})(globalThis);
