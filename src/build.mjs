// check: 화면을 읽고 이미지 작업이 필요한지 알린다.  build: 위젯용 data.json을 만든다.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { PAGE, parsePage, remember, texts, imageKey } from './round.mjs';

const json = (f, d) => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d;
async function read() {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(PAGE, { headers: { 'User-Agent': 'round-widget/1.0' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw Error('공개 화면 응답 ' + r.status);
      return { info: parsePage(await r.text()), at: new Date().toISOString() };
    } catch (e) { if (i === 2) throw e; await new Promise(f => setTimeout(f, 5000)); }
  }
}
const src = process.env.ROUND ? JSON.parse(process.env.ROUND) : await read();
const { info } = src, now = new Date(src.at);
const state = json('state.json', { history: {}, key: null, photo: null, cut: false });
const prizes = json('prizes.json', null);
const history = remember(state.history, info, now), t = texts(info, history, prizes, now), photo = info.car?.photo ?? null, cut = photo === state.photo && state.cut, key = imageKey(info, t) + cut;
const redraw = key !== state.key || !existsSync('images/images.json');

if (process.argv[2] === 'check') {
  const out = `round=${JSON.stringify(src)}\nredraw=${redraw}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, out);
  console.log(t, '이미지 다시 만들기:', redraw);
} else {
  if (redraw) {
    const { original, make } = await import('./images.mjs');
    mkdirSync('images', { recursive: true });
    if (photo && (photo !== state.photo || !existsSync('images/car.png'))) await original(photo, 'images/car.png');
    writeFileSync('images/images.json', JSON.stringify(await make(info, t, photo ? 'images/car.png' : null)));
  }
  mkdirSync('site', { recursive: true });
  const body = JSON.stringify({ ...t, ...json('images/images.json') });
  if (body.length > 250000) throw Error('응답이 너무 큽니다.');
  writeFileSync('site/data.json', body);
  const next = JSON.stringify({ history, key, photo, cut }, null, 2) + '\n';
  if (!existsSync('state.json') || readFileSync('state.json', 'utf8') !== next) writeFileSync('state.json', next);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `new_photo=${!!photo && photo !== state.photo}\n`);
  if (prizes?.round !== info.round?.number && info.round) console.log(`::warning::${info.round.number}회차 입력이 없어 이전 경품을 그대로 표시하고 다음 차량명은 숨깁니다. 바뀌었다면 prizes.json을 수정해 주세요.`);
  console.log(t, body.length + '바이트');
}
