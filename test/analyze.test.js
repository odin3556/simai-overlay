const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('../extension/lib/simai/parse.js');
const { buildTimeline } = require('../extension/lib/simai/timing.js');
const { analyze, TAGS, AXES } = require('../extension/lib/analyze.js');

function run(text, opts) {
  const p = parse(text);
  return analyze(buildTimeline(p), p.bpmEvents, opts);
}
const tag = (r, id) => r.tags.find((t) => t.id === id);
const hitIds = (r) => r.tags.filter((t) => t.hit).map((t) => t.id);

test('タグは maiノーツの一覧の 57 個、軸は 6 つ', () => {
  assert.equal(TAGS.length, 57);
  assert.equal(new Set(TAGS.map((t) => t.id)).size, 57);
  assert.equal(AXES.length, 6);
  assert.deepEqual(TAGS.filter((t) => t.mode === 'manual').map((t) => t.name), ['やべー譜面', '練習におすすめ', 'maimai定番ソング']);
});

test('縦連: 同じ位置が 4 つ', () => {
  const r = run('(120){8}1,1,1,1,E');
  assert.equal(tag(r, 'jack').hits.length, 1);
  assert.equal(tag(r, 'jack').hit, true);
  assert.equal(tag(r, 'minijack').hits.length, 0);
});

test('トリル: BPM120 の 8 分は遅いトリル、BPM240 の 16 分は速いトリル', () => {
  const slow = run('(120){8}1,2,1,2,1,2,E');
  assert.ok(tag(slow, 'trill').hit);
  assert.ok(!tag(slow, 'fasttrill').hit);
  const fast = run('(240){16}1,2,1,2,1,2,E');
  assert.ok(tag(fast, 'fasttrill').hit);
  assert.equal(tag(fast, 'fasttrill').note, '最速 16分');
});

test('軸押しトリル: 片方は同じ位置、もう片方が動く', () => {
  const r = run('(120){8}1,3,1,4,1,5,1,6,E');
  assert.ok(tag(r, 'axistrill').hit);
  assert.ok(!tag(r, 'trill').hit);
});

test('回転と流し: 8 つ以上で回転、4〜7 つで流し。速さで分ける', () => {
  const spin = run('(150){32}1,2,3,4,5,6,7,8,1,E');
  assert.ok(tag(spin, 'fastspin').hit);
  assert.ok(!tag(spin, 'fastswipe').hit);
  const swipe = run('(120){8}1,2,3,4,E');
  assert.ok(tag(swipe, 'slowswipe').hit);
  assert.ok(!tag(swipe, 'fastswipe').hit);
  assert.ok(tag(run('(200){16}1,2,3,4,E'), 'fastswipe').hit);
});

test('折り返し: 流しの向きが間を置かずに変わる', () => {
  const r = run('(120){16}1,2,3,4,3,2,1,E');
  assert.ok(tag(r, 'turn').hit);
});

test('ソフラン: BPM が途中で変わる', () => {
  const r = run('(120)1,(180)2,E');
  assert.ok(tag(r, 'soflan').hit);
  assert.equal(tag(r, 'soflan').hits[0].measure, 1);
  assert.ok(!tag(run('(120)1,(120)2,E'), 'soflan').hit);
});

test('停止: 動き出すまでが 4 分 1 つより長い', () => {
  assert.ok(tag(run('(120)1-5[2##4:1],E'), 'stop').hit);
  assert.ok(!tag(run('(120)1-5[4:1],E'), 'stop').hit);
});

test('速度違い: 1 つの星から速さの違うスライド', () => {
  assert.ok(tag(run('(120)1-5[4:1]*>4[2:1],E'), 'speeddiff').hit);
});

test('ウミユリ・タップで発射: なぞる間に 2 つ叩く、動き出す瞬間に叩く', () => {
  // スライドは 0.5 秒から 2.5 秒まで動く。3 は 0.5 秒（発射と同時）、4 と 6 はなぞっている間
  const r = run('(120){4}1-5[1:1],3,4,6,,E');
  assert.equal(tag(r, 'umiyuri').hits.length, 1);
  assert.equal(tag(r, 'umiyuri').hits[0].notes.length, 4); // 星・軌道・4・6（3 は発射と同時なので入れない）
  assert.ok(!tag(r, 'umiyuri').hit); // 当たりは 2 か所から
  assert.equal(tag(r, 'tapfire').hits.length, 1);
  assert.ok(tag(run('(120){4}1-5[1:1],3,4,6,8-4[1:1],7,6,2,,E'), 'umiyuri').hit);
});

test('連続同始点: 同じ星から 8 分未満と 8 分以上', () => {
  assert.ok(tag(run('(120){16}1-5[8:1],1-5[8:1],1-5[8:1],E'), 'samefast').hit);
  assert.ok(tag(run('(120){8}1-5[8:1],1-5[8:1],1-5[8:1],E'), 'sameslow').hit);
});

test('魔法陣: 対角の直線が 1 つずつずれて続く', () => {
  assert.ok(tag(run('(120){4}1-5[8:1],2-6[8:1],3-7[8:1],E'), 'mahoujin').hit);
});

test('手で付けるタグは自動では当たらない', () => {
  const r = run('(120){8}1,1,1,1,E');
  for (const t of r.tags.filter((t) => t.mode === 'manual')) assert.equal(t.hit, false);
});

test('スコア難は定数があるときだけ判定する', () => {
  const r = run('(120){8}1,2,3,4,E');
  assert.ok(!tag(r, 'score').hit);
  assert.match(tag(r, 'score').note, /定数が分からない/);
  assert.ok(tag(run('(120){8}1,2,3,4,E', { level: 13 }), 'score').hit);
});

test('見本の譜面: 軸は 0〜100、当たった場所には小節と秒がある', () => {
  const dir = path.join(__dirname, 'fixtures');
  for (const f of fs.readdirSync(dir)) {
    const r = run(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const a of r.axes) assert.ok(a.value >= 0 && a.value <= 100, `${f} ${a.name} ${a.value}`);
    for (const t of r.tags) for (const h of t.hits) {
      assert.ok(Number.isFinite(h.t0) && h.t1 >= h.t0, `${f} ${t.name}`);
      assert.ok(h.measure >= 1);
    }
    assert.ok(r.density.length > 60);
  }
  const ov = run(fs.readFileSync(path.join(dir, 'ov3rclock_14plus.simai'), 'utf8'));
  assert.ok(hitIds(ov).includes('volume'));
  assert.ok(hitIds(ov).includes('fastspin'));
});
