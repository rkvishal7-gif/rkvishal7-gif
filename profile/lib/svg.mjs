import { createHash } from 'node:crypto';
import { buildEmbeddedFontCss } from './font.mjs';

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shortHash(input) {
  return createHash('sha1').update(String(input)).digest('hex').slice(0, 7);
}

export function createPrng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  let i = 0;

  while (i < words.length) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      i++;
    } else if (lines.length < maxLines - 1) {
      lines.push(current || word);
      if (!current) i++;
      current = '';
    } else {
      // On final line: truncate cleanly only if more words won't fit
      if (!current) {
        current = word.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…';
      } else {
        current = current.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…';
      }
      i = words.length;
    }
  }
  if (current) lines.push(current);

  return lines;
}

export function cardCornerSquares(w, h, color, opacity = 0.55) {
  const s = 4;
  const g = 2;
  const p = 14;
  return `
    <g opacity="${opacity}">
      <rect x="${p}" y="${p}" width="${s}" height="${s}" rx="1" fill="${color}"/>
      <rect x="${p + s + g}" y="${p}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>
      <rect x="${p}" y="${p + s + g}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>

      <rect x="${w - p - s}" y="${p}" width="${s}" height="${s}" rx="1" fill="${color}"/>
      <rect x="${w - p - s * 2 - g}" y="${p}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>
      <rect x="${w - p - s}" y="${p + s + g}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>

      <rect x="${p}" y="${h - p - s}" width="${s}" height="${s}" rx="1" fill="${color}"/>
      <rect x="${p + s + g}" y="${h - p - s}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>
      <rect x="${p}" y="${h - p - s * 2 - g}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>

      <rect x="${w - p - s}" y="${h - p - s}" width="${s}" height="${s}" rx="1" fill="${color}"/>
      <rect x="${w - p - s * 2 - g}" y="${h - p - s}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>
      <rect x="${w - p - s}" y="${h - p - s * 2 - g}" width="${s}" height="${s}" rx="1" fill="${color}" opacity="0.5"/>
    </g>
  `;
}

export async function wrapSvg({
  width,
  height,
  title,
  theme,
  css,
  textUsed,
  defs = '',
  body,
  includeBold = true,
  radius = 16,
}) {
  const fontCss = await buildEmbeddedFontCss(textUsed, { includeBold });
  const baseCss = `
    ${fontCss}
    .t { font-family: 'JBMono', monospace; }
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; }
    }
    ${css}
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <defs>
    ${defs}
  </defs>
  <style><![CDATA[
${baseCss}
  ]]></style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
  ${cardCornerSquares(width, height, theme.squares[2], 0.45)}
  ${body}
</svg>
`;
}

// Lightweight structural & GitHub-rule validator (zero external deps)
export function validateSvg(svg, name) {
  const errors = [];
  if (!svg.startsWith('<svg ') || !svg.trimEnd().endsWith('</svg>')) {
    errors.push('Missing root <svg>...</svg> envelope');
  }
  if (/<script\b/i.test(svg)) errors.push('Contains forbidden <script> tag');
  if (/:hover\b/i.test(svg)) errors.push('Contains forbidden :hover rule');
  if (/<foreignObject\b/i.test(svg)) errors.push('Contains forbidden <foreignObject> tag');
  if (/@import\b/i.test(svg)) errors.push('Contains forbidden @import');
  if (/\b(?:href|xlink:href)\s*=\s*["']https?:/i.test(svg)) {
    errors.push('Contains external URL reference');
  }
  if (/url\(\s*['"]?https?:/i.test(svg)) errors.push('Contains external CSS url()');
  if (!svg.includes('data:font/woff2;base64,')) errors.push('Missing embedded JetBrains Mono font');
  if (!svg.includes('prefers-reduced-motion')) errors.push('Missing prefers-reduced-motion rule');

  // Ensure balanced tags outside CDATA and comments
  const stripped = svg
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const tagRegex = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  const stack = [];
  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const [full, tag, selfClose] = match;
    if (full.startsWith('</')) {
      const top = stack.pop();
      if (top !== tag) {
        errors.push(`Mismatched closing tag </${tag}> (expected </${top ?? 'none'}>)`);
        break;
      }
    } else if (!selfClose) {
      stack.push(tag);
    }
  }
  if (stack.length > 0) {
    errors.push(`Unclosed tags: ${stack.join(', ')}`);
  }

  return { name, ok: errors.length === 0, errors };
}
