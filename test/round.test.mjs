import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, remember, texts, imageKey, width } from '../src/round.mjs';

const round = n => ({ roundNumber: n, postStartAt: n === 4 ? '2026-12-14T00:00:00' : '2026-12-28T00:00:00', postEndAt: n === 4 ? '2026-12-27T23:59:59.999999' : '2027-01-10T23:59:59.999999', announceAt: n === 4 ? '2026-12-30T14:00:00' : '2027-01-13T14:00:00' });
const car = { carNumber: '12가3456', makerName: '기아', modelDetailName: '더 뉴 스포티지 5세대', gradeDetailName: '시그니처', specialPrice: 1950, discountRate: 30, images: [{ fullPath: 'https://cdn.charancha.com/thumbnails/uploads/carimg/xxlarge/2026/a.webp' }] };
const page = d => { const s = JSON.stringify(`1:["$",{"state":{"queries":[{"state":{"data":{"other":1}}},{"state":{"data":${JSON.stringify(d)}}}]}}]`).slice(1, -1); const h = Math.floor(s.length / 2); let c = h; while (s[c - 1] === '\\' || /\\u[0-9a-f]{0,3}$/.test(s.slice(0, c))) c--; return `<script>self.__next_f.push([1,"${s.slice(0, c)}"])</script><script>self.__next_f.push([1,"${s.slice(c)}"])</script>`; };
const data = (code, n, next = null) => ({ entryState: { code }, round: n ? round(n) : null, nextOpenAt: next, vehicles: n ? [car] : [] });
const at = s => new Date(s + '+09:00');
const P = { round: 4, prizes: ['상품권 5만원 20명', '커피 쿠폰 100명'], nextCar: '스포티지' };

test('차량번호를 버린다', () => { const i = parsePage(page(data('OPEN', 5))); assert.ok(!JSON.stringify(i).includes('3456')); assert.equal(i.car.photo, car.images[0].fullPath); });
test('5회차가 시작돼도 4회차 발표를 먼저 보여주고, 발표 후 5회차로 넘어간다', () => {
  let h = remember({}, parsePage(page(data('OPEN', 4))), at('2026-12-27T12:00:00'));
  const i = parsePage(page(data('OPEN', 5)));
  let now = at('2026-12-28T00:07:00'); h = remember(h, i, now); let t = texts(i, h, P, now);
  assert.equal(t.status, '위클리카 5회차 응모 중'); assert.equal(t.announce, '4회차 발표 12.30(수) 14:00'); assert.equal(t.deadline, '응모 마감 1.10(일) 23:59');
  now = at('2026-12-30T14:07:00'); h = remember(h, i, now); t = texts(i, h, P, now);
  assert.equal(t.announce, '5회차 발표 1.13(수) 14:00'); assert.deepEqual(Object.keys(h), ['5']);
});
test('회차가 바뀌면 경품은 이어서 보여주고 다음 차량은 비운다', () => { const i = parsePage(page(data('OPEN', 5, '2027-01-11T00:00:00'))), now = at('2026-12-28T01:00:00'); const t = texts(i, remember({}, i, now), P, now); assert.deepEqual([t.prize1, t.prize2], P.prizes); assert.equal(texts({ ...i, round: null, code: null }, {}, P, now).prize1, ''); assert.equal(t.next, '다음 1.11(월) 00:00'); });
test('마감, 공개 예정, 회차 없음', () => {
  const now = at('2026-12-28T00:00:30');
  let i = parsePage(page(data('CLOSED', 4))); assert.equal(texts(i, remember({}, i, now), P, now).status, '위클리카 4회차 응모 마감');
  i = parsePage(page(data('UPCOMING', 5))); assert.equal(texts(i, remember({}, i, now), P, now).deadline, '응모 시작 12.28(월) 00:00');
  i = parsePage(page(data(null, 0))); const t = texts(i, remember({ 4: '2026-12-30T14:00:00' }, i, now), P, now); assert.equal(t.status, '진행 중인 회차 없음'); assert.equal(t.car, ''); assert.equal(t.announce, '4회차 발표 12.30(수) 14:00');
});
test('구조가 바뀌거나 값이 이상하면 멈춘다', () => {
  assert.throws(() => parsePage('<html></html>'));
  assert.throws(() => parsePage(page({ ...data('OPEN', 4), round: { ...round(4), announceAt: null } })));
  const i = parsePage(page(data('NEW', 4))); assert.throws(() => texts(i, {}, P, at('2026-12-24T00:00:00')));
});
test('긴 문구도 칸을 넘지 않는다', () => {
  const i = parsePage(page(data('OPEN', 12))); i.car = { ...i.car, maker: '메르세데스-벤츠', model: 'E클래스 W214 카브리올레 스페셜', trim: '익스클루시브' };
  const t = texts(i, { 12: '2027-01-13T14:00:00' }, { round: 12, prizes: ['아주 길고 긴 이름의 백화점 상품권 100만원 20명'] }, at('2026-12-28T01:00:00'));
  assert.ok(width(t.car) <= 226, t.car); assert.ok(width(t.prize1) <= 194, t.prize1); assert.ok(Object.values(t).every(v => Buffer.byteLength(v) <= 512));
});
test('시각만 바뀌면 이미지를 다시 만들지 않는다', () => { const i = parsePage(page(data('OPEN', 4))); const a = texts(i, {}, P, at('2026-12-24T10:00:00')), b = texts(i, {}, P, at('2026-12-24T11:00:00')); assert.equal(imageKey(i, a), imageKey(i, b)); assert.notEqual(a.asOf, b.asOf); });
test('폭죽은 펼친 화면 문구에만 붙고, 없는 경품에는 붙지 않는다', () => {
  const i = parsePage(page(data('OPEN', 4))), now = at('2026-12-24T10:00:00');
  let t = texts(i, remember({}, i, now), P, now); assert.deepEqual([t.prize1, t.prize2], P.prizes); assert.deepEqual([t.gift1, t.gift2], P.prizes.map(p => '🎉 ' + p));
  t = texts(i, {}, { round: 4, prizes: ['상품권'] }, now); assert.equal(t.gift2, '');
});
test('일정은 회차가 겹쳐도 날짜순이다', () => {
  const lines = t => [t.line1, t.line2, t.line3];
  let i = parsePage(page(data('OPEN', 4, '2026-12-28T00:00:00'))), now = at('2026-12-24T10:00:00');
  assert.deepEqual(lines(texts(i, remember({}, i, now), P, now)), ['응모 마감 12.27(일) 23:59', '다음 12.28(월) 스포티지', '4회차 발표 12.30(수) 14:00']);
  i = parsePage(page(data('OPEN', 5, '2027-01-11T00:00:00'))); now = at('2026-12-28T01:00:00');
  assert.deepEqual(lines(texts(i, remember({ 4: '2026-12-30T14:00:00' }, i, now), P, now)), ['4회차 발표 12.30(수) 14:00', '응모 마감 1.10(일) 23:59', '다음 1.11(월) 00:00']);
  i = parsePage(page(data(null, 0))); assert.deepEqual(lines(texts(i, {}, P, now)), ['', '', '']);
});
