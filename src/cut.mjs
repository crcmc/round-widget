// 현재 차량 사진의 배경을 지운다. 시험이면 결과만 work/에 남긴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { cutout } from './images.mjs';
const state = JSON.parse(readFileSync('state.json', 'utf8')), trial = process.argv[2] === 'test';
if (!state.photo) throw Error('차량 사진이 없습니다.');
await cutout(state.photo, trial ? 'work/result.png' : 'images/car.png');
if (!trial) writeFileSync('state.json', JSON.stringify({ ...state, cut: true }, null, 2) + '\n');
