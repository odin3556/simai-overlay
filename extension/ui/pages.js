// maiノーツ・simai wiki のページの作りに依存する所（YouTube の分は youtube.js）。
// ページから simai の文字・曲名・定数を読み、maiノーツなら再生位置を小節で動かす。
// ページの作りが変わったら、ここだけ直せばよいようにしてある。
(function (root) {
  'use strict';

  const PC = root.SimaiPageChart;

  // いまのページが分析できるページか: 'mainotes' / 'atwiki' / null
  function site() {
    if (location.hostname === 'mai-notes.com' && location.pathname.startsWith('/player/')) return 'mainotes';
    if (location.hostname === 'w.atwiki.jp' && location.pathname.startsWith('/simai/pages/')) return 'atwiki';
    return null;
  }

  // ---- maiノーツ（mai-notes.com/player/〜）----
  // 譜面は「simai 譜面データ」の欄（textarea#simaiInput）、曲名は .song-info-title .title、定数は #songInfoLevel .value
  function readMaiNotes() {
    const ta = document.getElementById('simaiInput');
    const simai = ta ? ta.value.trim() : '';
    const titleEl = document.querySelector('.song-info-title .title');
    const lvEl = document.querySelector('#songInfoLevel .value');
    return {
      site: 'mainotes',
      title: titleEl ? titleEl.textContent.trim() : PC.titleFromDocTitle(document.title),
      level: lvEl ? PC.levelFromText(lvEl.textContent) : null,
      charts: simai ? [{ key: 'page', diff: null, label: 'この譜面', simai }] : [],
    };
  }

  // maiノーツの再生位置を、小節（0 から数える）へ動かす。動かせなければ false
  function seekMaiNotes(measureIndex) {
    const s = document.getElementById('measureSlider');
    if (!s) return false;
    const max = Number(s.max) || 0;
    s.value = String(Math.max(0, Math.min(max, Math.round(measureIndex))));
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // ---- simai wiki（w.atwiki.jp/simai/pages/〜）----
  // 「MASTER」などの見出しの下に、simai が何個かのかたまりで入っている。次の見出しまでをつなぐ
  function readAtwiki() {
    const body = document.getElementById('wikibody') || document.body;
    const charts = [];
    for (const h of body.querySelectorAll('h2, h3')) {
      const d = PC.diffFromHeading(h.textContent);
      if (!d) continue;
      const blocks = [];
      for (let n = h.nextElementSibling; n && !/^H[1-3]$/.test(n.tagName); n = n.nextElementSibling) {
        if (n.tagName === 'BR') continue;
        // innerText なら <br> も改行になる（simai の || コメントは行の終わりまでなので、改行が要る）
        blocks.push(n.innerText != null ? n.innerText : n.textContent);
      }
      const simai = PC.joinBlocks(blocks);
      if (/[1-8]/.test(simai) && simai.includes(',')) charts.push({ key: d.key, diff: d.key === 'easy' ? null : d.key, label: d.name, simai });
    }
    return { site: 'atwiki', title: PC.titleFromDocTitle(document.title), level: null, charts };
  }

  function read() {
    const s = site();
    if (s === 'mainotes') return readMaiNotes();
    if (s === 'atwiki') return readAtwiki();
    return null;
  }

  root.SimaiPages = { site, read, seekMaiNotes };
})(globalThis);
