// 공개 화면의 HTML에서 필요한 값만 골라내고, 위젯에 표시할 문구로 바꾼다.
export const PAGE = 'https://charancha.com/weekly-car';

export function parsePage(html) {
  let text = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) text += JSON.parse(`"${m[1]}"`);
  for (let at = text.indexOf('"queries":['); at >= 0; at = text.indexOf('"queries":[', at + 1)) {
    const list = JSON.parse(balanced(text, at + '"queries":'.length));
    const data = list.map(q => q?.state?.data).find(d => d && typeof d === 'object' && 'entryState' in d && 'round' in d);
    if (data) return pick(data);
  }
  throw Error('회차 정보를 찾지 못했습니다. 공개 화면의 구조가 바뀌었을 수 있습니다.');
}

function balanced(s, start) {
  let depth = 0, quoted = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && --depth === 0) return s.slice(start, i + 1);
  }
  throw Error('회차 정보가 중간에 끊겼습니다.');
}

// 차량번호 등 쓰지 않는 값은 여기서 버린다.
function pick(d) {
  const r = d.round, v = d.vehicles?.[0];
  if (r && !Number.isInteger(r.roundNumber)) throw Error('회차 번호가 올바르지 않습니다.');
  if (r) for (const k of ['postStartAt', 'postEndAt', 'announceAt']) kst(r[k]);
  if (d.nextOpenAt) kst(d.nextOpenAt);
  return {
    code: d.entryState?.code ?? null,
    round: r ? { number: r.roundNumber, start: r.postStartAt, end: r.postEndAt, announce: r.announceAt } : null,
    next: d.nextOpenAt ?? null,
    car: v ? { maker: v.makerName, model: v.modelDetailName, trim: v.gradeDetailName ?? '', price: v.specialPrice, off: v.discountAmount, rate: v.discountRate, photo: findPhoto(v) } : null,
  };
}

function findPhoto(v) {
  const m = JSON.stringify(v).match(/https:\/\/cdn\.charancha\.com\/[^"\\?]*\/carimg\/[^"\\?]+\.(?:webp|jpe?g|png)/);
  return m ? m[0] : null;
}

// 원본 시각은 시간대 표시가 없는 한국 시간이다.
export function kst(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s ?? '');
  if (!m) throw Error('일시 형식이 올바르지 않습니다: ' + s);
  return new Date(`${m[0]}:00+09:00`);
}
export function when(d) {
  const k = new Date(d.getTime() + 9 * 3600e3), p = n => String(n).padStart(2, '0');
  return { date: `${k.getUTCMonth() + 1}.${k.getUTCDate()}`, day: '일월화수목금토'[k.getUTCDay()], time: `${p(k.getUTCHours())}:${p(k.getUTCMinutes())}` };
}
const full = s => { const w = when(kst(s)); return `${w.date}(${w.day}) ${w.time}`; };

export const width = s => [...s].reduce((n, c) => n + (c.codePointAt(0) > 0x2e80 ? 18.5 : 10.5), 0);
export function fit(options, max) {
  const ok = options.find(o => width(o) <= max);
  if (ok) return ok;
  let s = options.at(-1);
  while (s && width(s + '…') > max) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

// 새 회차가 시작돼도 이전 회차 발표 일정을 잃지 않도록 발표 일시를 보관한다.
export function remember(history, info, now) {
  const h = { ...history };
  if (info.round) h[info.round.number] = info.round.announce;
  const keep = Object.keys(h).map(Number).sort((a, b) => a - b).filter(n => kst(h[n]) > now || n === info.round?.number);
  return Object.fromEntries(keep.map(n => [n, h[n]]));
}

export function texts(info, history, prizes, now) {
  const r = info.round, a = when(now), n = r?.number;
  const label = { OPEN: '응모 중', CLOSED: '응모 마감', UPCOMING: '공개 예정' }[info.code];
  if (r && !label) throw Error('알 수 없는 상태입니다: ' + info.code);
  const waiting = Object.keys(history).map(Number).sort((x, y) => x - y).filter(k => kst(history[k]) > now);
  const shown = waiting[0] ?? n;
  const mine = r && prizes?.round === n ? prizes : null;
  const p = ((r && prizes?.prizes) || []).slice(0, 2).map(s => fit([String(s)], 194));
  const nextOk = info.next && kst(info.next) > now;
  const t = {
    status: r ? `위클리카 ${n}회차 ${label}` : '진행 중인 회차 없음',
    car: info.car ? fit([`${info.car.maker} ${info.car.model} ${info.car.trim}`.trim(), `${info.car.maker} ${info.car.model}`, info.car.model], 226) : '',
    deadline: !r ? '' : info.code === 'UPCOMING' ? `응모 시작 ${full(r.start)}` : `응모 마감 ${full(r.end)}`,
    announce: shown && history[shown] ? `${shown}회차 발표 ${full(history[shown])}` : '',
    next: nextOk ? (mine?.nextCar ? fit([`다음 ${full(info.next).slice(0, -6)} ${mine.nextCar}`, `다음 ${full(info.next)}`], 232) : `다음 ${full(info.next)}`) : '',
    prize1: p[0] ?? '', prize2: p[1] ?? '',
    asOf: `${a.date} ${a.time} 기준`,
  };
  // 0.4.1 펼친 화면용. 카드에는 경품 그림이 있으므로 폭죽은 gift1, gift2에만 붙인다.
  [t.gift1, t.gift2] = [t.prize1, t.prize2].map(s => s && `🎉 ${s}`);
  // 일정은 회차가 겹쳐도 항상 날짜순으로 보여 준다.
  const days = [[t.deadline, r && (info.code === 'UPCOMING' ? r.start : r.end)], [t.next, info.next], [t.announce, history[shown]]];
  const lines = days.filter(d => d[0]).sort((x, y) => kst(x[1]) - kst(y[1])).map(d => d[0]);
  for (const i of [0, 1, 2]) t[`line${i + 1}`] = lines[i] ?? '';
  return t;
}

// 이미지를 다시 만들어야 하는지 판단하는 값
export const imageKey = (info, t) => JSON.stringify([info.car?.photo ?? null, info.car?.rate ?? null, info.car?.price ?? null, info.car?.off ?? null, 'v8', t.prize1, t.prize2]);
