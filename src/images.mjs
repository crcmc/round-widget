import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';

const png = b => sharp(b).flatten({ background: '#000' }).greyscale().png({ compressionLevel: 9 }).toBuffer();
const blank = async (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: "#000" } }).greyscale().png().toBuffer();

// 새 차량은 먼저 원본 사진으로 표시하고, 배경은 별도 작업(cut.yml)에서 지운다.
export async function original(url, out) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error('차량 사진을 받지 못했습니다: ' + res.status);
  await sharp(Buffer.from(await res.arrayBuffer()), { limitInputPixels: 4e7 }).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).png().toFile(out);
}
export async function cutout(url, out) {
  mkdirSync('work', { recursive: true });
  await original(url, 'work/car.png');
  execFileSync('swift', ['src/cut.swift', 'work/car.png', 'work/cut.png'], { stdio: 'inherit', timeout: 240000 });
  await sharp('work/cut.png').resize(860, 860, { fit: 'inside' }).png().toFile(out);
}

// 흰 차는 어둡게, 검은 차는 밝게 맞춰 윤곽이 보이게 한다.
export async function car(file, W = 200) {
  const { data, info } = await sharp(file).ensureAlpha().resize(W, 100, { fit: 'contain', background: '#0000' }).raw().toBuffer({ resolveWithObject: true });
  const px = info.width * info.height, L = new Float64Array(px), seen = [];
  for (let i = 0; i < px; i++) {
    const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
    L[i] = (.2126 * r + .7152 * g + .0722 * b) / 255;
    if (a > 200) seen.push(L[i]);
  }
  if (!seen.length) throw Error('차량 사진이 비어 있습니다.');
  seen.sort((a, b) => a - b);
  const lo = seen[Math.floor(seen.length * .02)], hi = Math.max(seen[Math.floor(seen.length * .98)], lo + .1);
  const norm = v => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  const mean = seen.reduce((s, v) => s + norm(v), 0) / seen.length;
  const g = Math.min(2.2, Math.max(.5, Math.log(.36) / Math.log(Math.min(.95, Math.max(.05, mean)))));
  const out = Buffer.alloc(px);
  for (let i = 0; i < px; i++) out[i] = Math.round(235 * norm(L[i]) ** g * data[i * 4 + 3] / 255);
  return sharp(out, { raw: { width: W, height: 100, channels: 1 } }).sharpen({ sigma: .7 }).png().toBuffer();
}

const won = n => Number(n).toLocaleString('en-US') + '만원';
const size = (s, max, limit) => Math.min(max, Math.floor(limit / [...s].reduce((n, c) => n + (c.codePointAt(0) > 0x2e80 ? .88 : c === ',' ? .28 : .57), 0)));
const line = (s, x, y, fs, fill = '#000', anchor = 'middle', gap = 0) => `<text x="${x}" y="${y}" font-size="${fs}" font-weight="700" fill="${fill}" text-anchor="${anchor}" letter-spacing="${gap}">${s}</text>`;
// 위쪽은 '당첨 시 할인'과 할인율, 가운데는 할인 금액, 아래쪽은 당첨 구매가
const badge = c => {
  const off = won(c.off), price = won(c.price), rate = `${Number(c.rate)}%`;
  return png(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif"><rect x="1" y="1" width="98" height="98" rx="8" fill="none" stroke="#777" stroke-width="2"/><path d="M9 1H91a8 8 0 0 1 8 8V62H1V9a8 8 0 0 1 8-8Z" fill="#fff"/>${line('당첨 시 할인', 5, 21, 12, '#000', 'start', -.6)}${line(rate, 96, 21, size(rate, 15, 32), '#000', 'end', -.4)}${line(off, 50, 51, size(off, 25, 98), '#000', 'middle', -.8)}${line(price, 50, 88, size(price, 20, 88), '#fff')}</svg>`));
};
// 0.4.0 화면: 차량과 가격 박스를 300×100 그림 하나로 그린 뒤 세 조각으로 나눈다.
// 위 흰 박스는 할인, 아래 테두리 박스는 판매가. 사이를 띄워 구분한다.
// 카드는 차량을, 펼친 화면은 박스를 더 크게 쓴다.
const R = 299, CARD = 158, WIDE = 146;
const boxes = (c, X) => {
  const off = won(c.off), price = won(c.price), rate = `${Number(c.rate)}%`, mid = (X + R) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif"><rect x="${X}" width="${R - X}" height="61" rx="8" fill="#fff"/><rect x="${X + 1}" y="68" width="${R - X - 2}" height="31" rx="8" fill="none" stroke="#999" stroke-width="2"/>${line('당첨 시 할인', X + 8, 21, 14, '#000', 'start', -.4)}${line(rate, R - 7, 22, size(rate, 19, 42), '#000', 'end', -.4)}${line(off, mid, 53, size(off, 32, R - X - 7), '#000', 'middle', -.8)}${line('판매가', X + 8, 89, 12, '#bbb', 'start', -.4)}${line(price, R - 7, 91, size(price, 20, R - X - 55), '#fff', 'end', -.5)}</svg>`;
};
// 0.4.1 펼친 화면의 200×100 가격 박스. 두 조각으로 나눈다.
const wideBox = async c => {
  const off = won(c.off), price = won(c.price), rate = `${Number(c.rate)}%`;
  const all = await png(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif"><rect width="200" height="64" rx="8" fill="#fff"/><rect x="1" y="71" width="198" height="28" rx="8" fill="none" stroke="#999" stroke-width="2"/>${line('당첨 시 할인', 12, 21, 15, '#000', 'start', -.4)}${line(rate, 188, 23, size(rate, 20, 60), '#000', 'end', -.4)}${line(off, 100, 55, size(off, 34, 176), '#000', 'middle', -.8)}${line('판매가', 12, 91, 14, '#ccc', 'start', -.4)}${line(price, 188, 92, size(price, 21, 120), '#fff', 'end', -.4)}</svg>`));
  return Promise.all([0, 100].map(left => sharp(all).extract({ left, top: 0, width: 100, height: 100 }).png().toBuffer().then(png)));
};
const strip = async (c, cut, priced, w) => {
  const layers = [];
  if (cut) layers.push({ input: await car(cut, w), left: 0, top: 0 });
  if (priced) layers.push({ input: await png(Buffer.from(boxes(c, w + 8))), left: 0, top: 0, blend: 'lighten' });
  const all = await sharp({ create: { width: 300, height: 100, channels: 3, background: '#000' } }).composite(layers).png().toBuffer();
  return Promise.all([0, 100, 200].map(left => sharp(all).extract({ left, top: 0, width: 100, height: 100 }).png().toBuffer().then(png)));
};

const gift = y => `<g transform="translate(3 ${y})" fill="#fff"><path d="M0 7H22V12H0Z"/><path d="M2 14H20V26H2Z"/><path d="M11 7C2 6 4-1 8 2 10 3 11 5 11 7 11 5 12 3 14 2 18-1 20 6 11 7Z" fill="none" stroke="#fff" stroke-width="2"/><path d="M10 7H12V26H10Z" fill="#000"/></g>`;
const icons = { 올리브영: 'oliveyoung', 스타벅스: 'coffee' };
export const iconOf = p => Object.keys(icons).find(k => p?.startsWith(k)) ?? (p ? 'gift' : '');
// 경품 그림. 등록된 그림이 없는 경품은 선물 상자로 표시한다.
const gifts = async (...ps) => {
  const kinds = ps.map(iconOf), box = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="60">${kinds.map((k, i) => k === 'gift' ? gift(1 + 30 * i) : '').join('')}</svg>`;
  const art = kinds.flatMap((k, i) => icons[k] ? [{ input: new URL(`prizes/${icons[k]}.png`, import.meta.url).pathname, left: 0, top: 1 + 30 * i }] : []);
  return png(await sharp({ create: { width: 28, height: 60, channels: 3, background: '#000' } }).composite([{ input: Buffer.from(box) }, ...art]).png().toBuffer());
};

export async function make(info, t, cutFile) {
  const c = info.car, whole = c && cutFile && existsSync(cutFile) ? await car(cutFile) : null;
  const half = left => whole ? sharp(whole).extract({ left, top: 0, width: 100, height: 100 }).png().toBuffer().then(png) : blank(100, 100);
  const priced = c && Number.isFinite(c.rate) && Number.isFinite(c.price) && Number.isFinite(c.off);
  const all = { carL: await half(0), carR: await half(100), badge: priced ? await badge(c) : await blank(100, 100), gifts: await gifts(t.prize1, t.prize2) };
  // badge는 0.3.0용이다. 0.4.0은 카드에 view1~3, 펼친 화면에 wide1~3을 쓴다.
  [all.view1, all.view2, all.view3] = await strip(c, whole && cutFile, priced, CARD);
  [all.wide1, all.wide2, all.wide3] = await strip(c, whole && cutFile, priced, WIDE);
  // 0.4.1의 펼친 화면은 carL, carR(200 폭 차량)과 box1, box2를 쓴다.
  [all.box1, all.box2] = priced ? await wideBox(c) : [await blank(100, 100), await blank(100, 100)];
  return Object.fromEntries(Object.entries(all).map(([k, b]) => [k, b.toString('base64')]));
}
