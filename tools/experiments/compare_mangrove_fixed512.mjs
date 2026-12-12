import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:5173').origin;
const fixture = new URL('../../docs/qa/visual-parity-20261203/mangrove/', import.meta.url);
const inputs = JSON.parse(await readFile(new URL('substrate-inputs.json', fixture)));
const reference = await sharp(await readFile(new URL('substrate-webgl.png', fixture))).ensureAlpha().raw().toBuffer();
const browser = await chromium.launch({channel: process.env.QA_BROWSER ?? 'msedge', args: ['--enable-unsafe-webgpu']});
try {
  const page = await browser.newPage();
  const url = origin + '/mangrove-bake-probe';
  await page.route(url, route => route.fulfill({contentType: 'text/html', body: '<!doctype html>'}));
  await page.goto(url);
  const packed = await page.evaluate(async data => {
    const {readMangroveSubstrate} = await import('/tools/experiments/mangrove-fixed512-probe.js');
    return readMangroveSubstrate(data);
  }, inputs);
  const result = Buffer.from(packed, 'base64');
  if (result.length !== reference.length) throw Error('Different texture dimensions');
  const sums = [0, 0, 0, 0], maximum = [0, 0, 0, 0];
  for (let i = 0; i < result.length; i++) {
    const difference = Math.abs(result[i] - reference[i]);
    sums[i % 4] += difference;
    maximum[i % 4] = Math.max(maximum[i % 4], difference);
  }
  console.log({meanAbsoluteRGBA8: sums.map(sum => sum / (result.length / 4)), maximum});
} finally {
  await browser.close();
}
