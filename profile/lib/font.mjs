import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const regularFontPath = require.resolve(
  '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'
);
const boldFontPath = require.resolve(
  '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'
);

let rawRegularPromise;
let rawBoldPromise;

function getRawFonts() {
  if (!rawRegularPromise) rawRegularPromise = readFile(regularFontPath);
  if (!rawBoldPromise) rawBoldPromise = readFile(boldFontPath);
  return Promise.all([rawRegularPromise, rawBoldPromise]);
}

function uniqueSortedChars(text) {
  const set = new Set();
  for (const ch of text) {
    if (ch !== '\n' && ch !== '\r') set.add(ch);
  }
  // Always keep space so layout metrics never break
  set.add(' ');
  return [...set].sort().join('');
}

export async function buildEmbeddedFontCss(text, { includeBold = true } = {}) {
  const chars = uniqueSortedChars(text);
  const [regularBuf, boldBuf] = await getRawFonts();

  const regularSubset = await subsetFont(regularBuf, chars, { targetFormat: 'woff2' });
  const blocks = [
    `@font-face{font-family:'JBMono';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${regularSubset.toString('base64')}) format('woff2');}`,
  ];

  if (includeBold) {
    const boldSubset = await subsetFont(boldBuf, chars, { targetFormat: 'woff2' });
    blocks.push(
      `@font-face{font-family:'JBMono';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,${boldSubset.toString('base64')}) format('woff2');}`
    );
  }

  return blocks.join('\n');
}
