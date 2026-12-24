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
export async function car(file) {
  const { data, info } = await sharp(file).ensureAlpha().resize(200, 100, { fit: 'contain', background: '#0000' }).raw().toBuffer({ resolveWithObject: true });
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
  return sharp(out, { raw: { width: 200, height: 100, channels: 1 } }).sharpen({ sigma: .7 }).png().toBuffer();
}

const won = n => Number(n).toLocaleString('en-US') + '만원';
const size = (s, max, limit) => Math.min(max, Math.floor(limit / [...s].reduce((n, c) => n + (c.codePointAt(0) > 0x2e80 ? .88 : c === ',' ? .28 : .57), 0)));
const line = (s, x, y, fs, fill = '#000', anchor = 'middle', gap = 0) => `<text x="${x}" y="${y}" font-size="${fs}" font-weight="700" fill="${fill}" text-anchor="${anchor}" letter-spacing="${gap}">${s}</text>`;
// 위쪽은 '당첨 시 할인'과 할인율, 가운데는 할인 금액, 아래쪽은 당첨 구매가
const badge = c => {
  const off = won(c.off), price = won(c.price), rate = `${Number(c.rate)}%`;
  return png(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif"><rect x="1" y="1" width="98" height="98" rx="8" fill="none" stroke="#777" stroke-width="2"/><path d="M9 1H91a8 8 0 0 1 8 8V62H1V9a8 8 0 0 1 8-8Z" fill="#fff"/>${line('당첨 시 할인', 5, 21, 12, '#000', 'start', -.6)}${line(rate, 96, 21, size(rate, 15, 32), '#000', 'end', -.4)}${line(off, 50, 51, size(off, 25, 98), '#000', 'middle', -.8)}${line(price, 50, 88, size(price, 20, 88), '#fff')}</svg>`));
};
const gift = y => `<g transform="translate(3 ${y})" fill="#fff"><path d="M0 7H22V12H0Z"/><path d="M2 14H20V26H2Z"/><path d="M11 7C2 6 4-1 8 2 10 3 11 5 11 7 11 5 12 3 14 2 18-1 20 6 11 7Z" fill="none" stroke="#fff" stroke-width="2"/><path d="M10 7H12V26H10Z" fill="#000"/></g>`;
const gifts = (a, b) => png(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="60"><rect width="28" height="60"/>${a ? gift(1) : ''}${b ? gift(31) : ''}</svg>`));

export async function make(info, t, cutFile) {
  const c = info.car, whole = c && cutFile && existsSync(cutFile) ? await car(cutFile) : null;
  const half = left => whole ? sharp(whole).extract({ left, top: 0, width: 100, height: 100 }).png().toBuffer().then(png) : blank(100, 100);
  const priced = c && Number.isFinite(c.rate) && Number.isFinite(c.price) && Number.isFinite(c.off);
  const all = { carL: await half(0), carR: await half(100), badge: priced ? await badge(c) : await blank(100, 100), gifts: await gifts(!!t.prize1, !!t.prize2) };
  return Object.fromEntries(Object.entries(all).map(([k, b]) => [k, b.toString('base64')]));
}
