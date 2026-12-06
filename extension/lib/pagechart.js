// maiノーツ・simai wiki のページから読んだ文字を、分析に使う形にする（DOM を使わない部分）。
// ページのどこを読むかは ui/pages.js にある。ここは「読んだ文字をどう扱うか」だけ。
(function (root) {
  'use strict';

  // 見出しの文字から難易度の名前。難易度の見出しでなければ null
  const DIFFS = [
    { name: 'Re:MASTER', key: 'remas', re: /^re\s*[:：]?\s*master$/i },
    { name: 'MASTER', key: 'mas', re: /^master$/i },
    { name: 'EXPERT', key: 'exp', re: /^expert$/i },
    { name: 'ADVANCED', key: 'adv', re: /^advanced$/i },
    { name: 'BASIC', key: 'bas', re: /^basic$/i },
    { name: 'EASY', key: 'easy', re: /^easy$/i },
  ];

  function diffFromHeading(text) {
    const s = String(text || '').normalize('NFKC').replace(/[\s　]+/g, ' ').trim();
    const d = DIFFS.find((x) => x.re.test(s));
    return d ? { name: d.name, key: d.key } : null;
  }

  // simai の文字のかたまりをつなぐ。前後の空白を取り、空のかたまりは捨てる
  function joinBlocks(blocks) {
    return blocks.map((b) => String(b || '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').trim()).filter(Boolean).join('\n');
  }

  // 「14.8」「14+」などから数（定数）。定数らしくなければ null
  function levelFromText(text) {
    const m = /(\d{1,2}\.\d)/.exec(String(text || ''));
    return m ? Number(m[1]) : null;
  }

  // ページの曲名（タブの題）から、サイト名などの飾りを取る
  function titleFromDocTitle(text) {
    return String(text || '').replace(/\s*-\s*maiノーツ\s*$/, '').replace(/\s*-\s*simai \[simulator of maimai\].*$/, '').trim();
  }

  // OTOGE DB の譜面の一覧から、このページの譜面を選ぶ。
  // diff（難易度のキー）か levI（定数）で候補をしぼり、残ったうちノーツの総数が合うものを先に。
  // dx: でらっくす譜面のページか（分からなければ null）
  function pickChart(charts, want) {
    let list = charts.slice();
    if (want.diff) list = list.filter((c) => c.diff === want.diff);
    if (want.levI != null) {
      const byLev = list.filter((c) => Math.abs(Number(c.levI) - want.levI) < 0.05);
      if (byLev.length) list = byLev;
    }
    if (want.dx != null) {
      const byDx = list.filter((c) => c.dx === want.dx);
      if (byDx.length) list = byDx;
    }
    if (want.total != null) {
      const same = list.filter((c) => c.notes && c.notes.total === want.total);
      if (same.length) list = same;
    }
    return list.length === 1 || (list.length && (want.diff || want.levI != null)) ? list[0] : null;
  }

  // タグのリクエストに貼る文字: 選んだタグの名前を、タグの一覧の順に「、」でつなぐ
  function requestText(tags, ids) {
    const set = new Set(ids);
    return tags.filter((t) => set.has(t.id)).map((t) => t.name).join('、');
  }

  const api = { DIFFS, diffFromHeading, joinBlocks, levelFromText, titleFromDocTitle, pickChart, requestText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SimaiPageChart = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
