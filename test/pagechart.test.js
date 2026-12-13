const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PC = require('../extension/lib/pagechart.js');
const { parse } = require('../extension/lib/simai/parse.js');
const { buildTimeline } = require('../extension/lib/simai/timing.js');
const { analyze, countNotes, TAGS } = require('../extension/lib/analyze.js');
const SDB = require('../extension/lib/songdb.js');

test('見出しから難易度（simai wiki）', () => {
  assert.equal(PC.diffFromHeading('MASTER').key, 'mas');
  assert.equal(PC.diffFromHeading(' Re:MASTER ').key, 'remas');
  assert.equal(PC.diffFromHeading('Re：MASTER').key, 'remas'); // 全角のコロン
  assert.equal(PC.diffFromHeading('ＥＸＰＥＲＴ').key, 'exp'); // 全角の文字
  assert.equal(PC.diffFromHeading('EASY').key, 'easy');
  assert.equal(PC.diffFromHeading('MASTER の注意'), null);
  assert.equal(PC.diffFromHeading('メニュー'), null);
});

test('simai のかたまりをつなぐ', () => {
  assert.equal(PC.joinBlocks(['(120)\n{4}1,2,', '  ', ' 3,4,\r\nE ']), '(120)\n{4}1,2,\n3,4,\nE');
});

test('定数とページの題', () => {
  assert.equal(PC.levelFromText('14.8'), 14.8);
  assert.equal(PC.levelFromText('14+'), null);
  assert.equal(PC.titleFromDocTitle('怒槌 - maiノーツ'), '怒槌');
  assert.equal(PC.titleFromDocTitle('好き！雪！本気マジック - simai [simulator of maimai]【12/6更新】 - atwiki（アットウィキ）'), '好き！雪！本気マジック');
});

test('OTOGE DB の譜面を選ぶ: 定数・難易度・ノーツの総数で', () => {
  const song = {
    title: 'x',
    lev_mas: '13', lev_mas_i: '13.2', lev_mas_notes: '700',
    dx_lev_mas: '14+', dx_lev_mas_i: '14.8', dx_lev_mas_notes: '1188',
    dx_lev_exp: '12', dx_lev_exp_i: '12.4', dx_lev_exp_notes: '600',
  };
  const charts = SDB.charts(song);
  assert.equal(PC.pickChart(charts, { levI: 14.8 }).id, 'dx_mas'); // maiノーツ（定数がページにある）
  assert.equal(PC.pickChart(charts, { diff: 'mas', total: 700 }).id, 'std_mas'); // simai wiki（スタンダードの譜面）
  assert.equal(PC.pickChart(charts, { diff: 'mas', total: 1188 }).id, 'dx_mas');
  assert.equal(PC.pickChart(charts, { diff: 'remas' }), null);
  assert.equal(PC.pickChart(charts, {}), null); // 手がかりがなければ選ばない
});

test('リクエストの文字は、タグの一覧の順に「、」でつなぐ', () => {
  const ids = [TAGS[5].id, TAGS[0].id, TAGS[2].id];
  assert.equal(PC.requestText(TAGS, ids), [TAGS[0].name, TAGS[2].name, TAGS[5].name].join('、'));
  assert.equal(PC.requestText(TAGS, []), '');
});

test('ノーツの数は公式と同じ分け方（OV3RCLOCK 14+ は OTOGE DB の数と合う）', () => {
  const text = fs.readFileSync(path.join(__dirname, 'fixtures', 'ov3rclock_14plus.simai'), 'utf8');
  const p = parse(text);
  const tl = buildTimeline(p);
  assert.deepEqual(countNotes(tl.events), { total: 927, tap: 685, hold: 40, slide: 91, touch: 24, break: 87 });
  assert.equal(analyze(tl, p.bpmEvents, {}).counts.total, 927);
});

test('ノーツの数: BREAK が先、タッチホールドはホールド', () => {
  const tl = buildTimeline(parse('(120){4}1b,Ch[4:1],2h[4:1],3-7[4:1],B4,\nE'));
  assert.deepEqual(countNotes(tl.events), { total: 6, tap: 1, hold: 2, slide: 1, touch: 1, break: 1 });
});
