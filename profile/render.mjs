import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderIconSvg } from './lib/icons.mjs';
import { textToPixelMatrix } from './lib/pixelFont.mjs';
import { loadPortraitLevels } from './lib/portrait.mjs';
import { buildSampleGithubData } from './lib/sampleData.mjs';
import {
  createPrng,
  esc,
  hashSeed,
  shortHash,
  validateSvg,
  wrapSvg,
  wrapText,
} from './lib/svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

const LANG_COLORS_LIGHT = ['#0E5E59', '#1D9186', '#46B5A7', '#7FCBC0', '#5A7D8C', '#94B2B8'];
const LANG_COLORS_DARK = ['#6EE2D0', '#31B9A8', '#1F8A82', '#17615F', '#6B9DB0', '#4A6E7A'];

async function loadGithubData(username) {
  try {
    const raw = await readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { data: parsed, isSample: parsed.source === 'sample' };
  } catch {
    return { data: buildSampleGithubData(username), isSample: true };
  }
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatMonth(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
}

function computeStreaks(weeks) {
  const days = [];
  for (const w of weeks ?? []) {
    for (const d of w.contributionDays ?? []) {
      days.push(d);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { length: 0, start: null, end: null, dates: new Set() };
  let run = 0;
  let runStart = null;
  let runDates = [];

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (run === 0) {
        runStart = day.date;
        runDates = [];
      }
      run++;
      runDates.push(day.date);
      if (run > longest.length) {
        longest = {
          length: run,
          start: runStart,
          end: day.date,
          dates: new Set(runDates),
        };
      }
    } else {
      run = 0;
      runStart = null;
      runDates = [];
    }
  }

  // Current streak: walk backwards from the last day (allow today to be 0 if yesterday > 0)
  let current = { length: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
    idx--;
  }
  if (idx >= 0 && days[idx].contributionCount > 0) {
    current.end = days[idx].date;
    while (idx >= 0 && days[idx].contributionCount > 0) {
      current.start = days[idx].date;
      current.length++;
      idx--;
    }
  }

  const firstDate = days[0]?.date ?? null;
  const lastDate = days[days.length - 1]?.date ?? null;
  return { days, longest, current, firstDate, lastDate };
}

function computeLevel(count, maxCount) {
  if (count <= 0) return 0;
  if (maxCount <= 0) return 1;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.78) return 3;
  return 4;
}

function largestRemainderPercents(entries) {
  const top = entries.filter((e) => e.size > 0).slice(0, 5);
  const restSize = entries.slice(5).reduce((sum, e) => sum + (e.size > 0 ? e.size : 0), 0);
  const buckets = [...top.map((e) => ({ name: e.name, size: e.size }))];
  if (restSize > 0) buckets.push({ name: 'Other', size: restSize });

  const total = buckets.reduce((sum, b) => sum + b.size, 0);
  if (!total) return [];

  const raw = buckets.map((b, i) => {
    const exact = (b.size / total) * 100;
    return {
      index: i,
      name: b.name,
      exact,
      floor: Math.floor(exact),
      rem: exact - Math.floor(exact),
    };
  });

  let remaining = 100 - raw.reduce((s, r) => s + r.floor, 0);
  const order = [...raw].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remaining; i++) {
    order[i % order.length].floor++;
  }

  return raw
    .map((r) => ({ name: r.name, percent: r.floor }))
    .filter((r) => r.percent > 0);
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeaderCard(config, theme, mode, portrait) {
  const W = 1280;
  const H = 420;

  // Left: 40x40 portrait rounded squares
  const portX = 52;
  const portY = 50;
  const portPitch = 8;
  const portCell = 6.5;
  const portRects = [];

  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      let level = portrait ? portrait.levels[r][c] : 0;
      if (!portrait) {
        // Minimal clean geometric fallback if no avatar exists
        const dist = Math.hypot(r - 19.5, c - 19.5);
        level = dist < 14 ? Math.max(1, Math.min(7, Math.round(7 - dist * 0.35))) : 0;
      }

      let fill;
      if (level === 0) {
        fill = theme.portrait[0];
      } else {
        // Flip shades between light and dark mode so the portrait always reads as a face
        const mapped = mode === 'dark' ? 8 - level : level;
        fill = theme.portrait[mapped];
      }

      const x = portX + c * portPitch;
      const y = portY + r * portPitch;
      // Quantize delay into 12 subtle ripple bands to keep SVG lightweight
      const band = Math.floor(((r + c) / 78) * 12);
      const cls = level === 0 ? 'bg-px' : `p-sq p-b${band}`;
      portRects.push(
        `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${portCell}" height="${portCell}" rx="1.5" fill="${fill}"/>`
      );
    }
  }

  // Right: 5x7 pixel font name on a square grid
  const { matrix, width: cols, height: rows } = textToPixelMatrix(config.shortName, {
    padX: 2,
    padY: 1,
    letterGap: 1,
  });
  const areaX = 428;
  const areaW = 804;
  const pitch = Math.min(19.5, Math.floor((areaW / cols) * 10) / 10);
  const sq = Math.max(6, Math.round((pitch - 3.2) * 10) / 10);
  const gridW = cols * pitch - (pitch - sq);
  const gridH = rows * pitch - (pitch - sq);
  const gridX = areaX;
  const gridY = Math.round(100 + (182 - gridH) / 2);

  const rng = createPrng(hashSeed(config.shortName + config.username));
  const bgGridRects = [];
  const nameRects = [];
  const nameClipRects = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = gridX + c * pitch;
      const y = gridY + r * pitch;
      const randLevel = rng() < 0.42 ? 0 : rng() < 0.72 ? 1 : rng() < 0.9 ? 2 : 1;
      const baseFill = theme.squares[randLevel];
      bgGridRects.push(
        `<rect class="n-bg" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sq}" height="${sq}" rx="3" fill="${baseFill}"/>`
      );

      if (matrix[r][c]) {
        const shadeIdx = r <= 2 ? 4 : r <= 5 ? 3 : 4;
        const fill = mode === 'dark' ? (r <= 2 ? theme.streakGlow : theme.squares[shadeIdx]) : theme.squares[shadeIdx];
        const delay = ((c / Math.max(1, cols - 1)) * 0.95).toFixed(2);
        nameRects.push(
          `<rect class="n-lit" style="animation-delay:${delay}s" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sq}" height="${sq}" rx="3" fill="${fill}"/>`
        );
        nameClipRects.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sq}" height="${sq}" rx="3"/>`
        );
      }
    }
  }

  const bandRules = Array.from({ length: 12 }, (_, i) => {
    const delay = (i * 0.085).toFixed(3);
    return `.p-b${i}{animation:popSquare 12.5s ease-in-out ${delay}s infinite;}`;
  }).join('\n');

  const roleLines = wrapText(config.role, 64, 2);
  const handle = `@${config.username}`;
  const eyebrowRight = 'AWS · DEVOPS';

  const defs = `
    <clipPath id="nameClip">
      ${nameClipRects.join('\n      ')}
    </clipPath>
    <linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="${mode === 'dark' ? '0.52' : '0.48'}"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  `;

  const css = `
    @keyframes popSquare {
      0%, 66% { opacity: 1; transform: scale(1); }
      72%, 77% { opacity: 0.08; transform: scale(0.35); }
      84%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes nameReveal {
      0%, 64% { opacity: 1; transform: scale(1); }
      70%, 76% { opacity: 0; transform: scale(0.3); }
      83%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes sweepMove {
      0%, 16% { transform: translateX(-260px); opacity: 0; }
      20% { opacity: 1; }
      46% { transform: translateX(${Math.round(gridW + 220)}px); opacity: 1; }
      50%, 100% { transform: translateX(${Math.round(gridW + 220)}px); opacity: 0; }
    }
    @keyframes cursorBlink {
      0%, 48% { opacity: 1; }
      50%, 98% { opacity: 0.2; }
      100% { opacity: 1; }
    }
    .p-sq {
      transform-box: fill-box;
      transform-origin: center;
    }
    .bg-px { opacity: 0.65; }
    .n-bg { opacity: ${mode === 'dark' ? '0.72' : '0.8'}; }
    .n-lit {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameReveal 12.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .sweep {
      animation: sweepMove 12.5s ease-in-out infinite;
    }
    .cursor {
      animation: cursorBlink 1.1s steps(1, end) infinite;
    }
    ${bandRules}
  `;

  const body = `
    <!-- Portrait frame -->
    <rect x="42" y="40" width="338" height="338" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
    <g>
      ${portRects.join('\n      ')}
    </g>

    <!-- Eyebrow -->
    <rect class="cursor" x="${areaX}" y="62" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
    <text class="t" x="${areaX + 19}" y="72" font-size="14" font-weight="700" fill="${theme.secondary}">${esc(handle)}</text>
    <rect x="${W - 168}" y="53" width="122" height="26" rx="6" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="1"/>
    <text class="t" x="${W - 107}" y="70" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.badgeText}" letter-spacing="0.8">${esc(eyebrowRight)}</text>

    <!-- Name pixel grid -->
    <rect x="${gridX - 10}" y="${gridY - 10}" width="${(gridW + 20).toFixed(1)}" height="${(gridH + 20).toFixed(1)}" rx="12" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>
    <g>
      ${bgGridRects.join('\n      ')}
    </g>
    <g>
      ${nameRects.join('\n      ')}
    </g>
    <g clip-path="url(#nameClip)">
      <rect class="sweep" x="${gridX - 80}" y="${gridY - 10}" width="180" height="${(gridH + 20).toFixed(1)}" fill="url(#sweepGrad)"/>
    </g>

    <!-- Role -->
    ${roleLines
      .map(
        (line, idx) =>
          `<text class="t" x="${areaX}" y="${312 + idx * 26}" font-size="16.5" font-weight="400" fill="${theme.text}">${esc(line)}</text>`
      )
      .join('\n    ')}

    <!-- Location -->
    <g transform="translate(${areaX}, 361)">
      <rect x="0" y="0" width="14" height="14" rx="4" fill="${theme.squares[3]}"/>
      <rect x="4.5" y="4.5" width="5" height="5" rx="1.2" fill="${theme.card}"/>
      <text class="t" x="23" y="12" font-size="14" font-weight="700" fill="${theme.secondary}">${esc(config.location)}</text>
    </g>
  `;

  const textUsed = [handle, eyebrowRight, ...roleLines, config.location].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: `${config.shortName} — ${config.role}`,
    theme,
    css,
    textUsed,
    defs,
    body,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (git log --graph)
// ---------------------------------------------------------------------------
async function renderAboutCard(config, theme) {
  const W = 1280;
  const commits = config.about ?? [];
  const rowPitch = commits.length >= 6 ? 42 : 48;
  const firstY = 100;
  const H = Math.max(240, firstY + commits.length * rowPitch + 12);
  const lastY = firstY + (commits.length - 1) * rowPitch;

  const branchX = 58;
  const titleText = '$ git log --graph --oneline --decorate';
  const rows = commits.map((c, idx) => {
    const hash = shortHash(`${c.message}|${c.date}`);
    const y = firstY + idx * rowPitch;
    const isHead = idx === 0;
    const delay = (idx * 0.24).toFixed(2);
    const maxMsgChars = isHead ? 68 : 82;
    const msg =
      c.message.length > maxMsgChars ? c.message.slice(0, maxMsgChars - 1).trimEnd() + '…' : c.message;

    const headBadge = isHead
      ? `<rect x="164" y="${y - 17}" width="136" height="24" rx="5" fill="${theme.badgeBg}" stroke="${theme.squares[2]}" stroke-width="1"/>
         <text class="t" x="232" y="${y - 1}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.badgeText}">(HEAD -&gt; main)</text>`
      : '';
    const msgX = isHead ? 314 : 164;

    return {
      textForFont: `${hash} ${isHead ? '(HEAD -> main)' : ''} ${msg} ${c.date}`,
      svg: `
        <g class="commit-row" style="animation-delay:${delay}s">
          ${isHead ? `<rect x="${branchX - 11}" y="${y - 15}" width="22" height="22" rx="6" fill="${theme.squares[1]}" opacity="0.7"/>` : ''}
          <rect x="${branchX - 7}" y="${y - 11}" width="14" height="14" rx="3.5" fill="${isHead ? theme.squares[4] : theme.squares[2]}" stroke="${theme.card}" stroke-width="2"/>
          <text class="t" x="86" y="${y}" font-size="14" font-weight="700" fill="${theme.squares[3]}">${esc(hash)}</text>
          ${headBadge}
          <text class="t" x="${msgX}" y="${y}" font-size="14" font-weight="${isHead ? '700' : '400'}" fill="${theme.text}">${esc(msg)}</text>
          <rect x="${W - 158}" y="${y - 17}" width="112" height="24" rx="5" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="0.9"/>
          <text class="t" x="${W - 102}" y="${y - 1}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.badgeText}">${esc(c.date)}</text>
        </g>
      `,
    };
  });

  const css = `
    @keyframes drawLine {
      0%, 66% { stroke-dashoffset: 0; opacity: 1; }
      72%, 76% { stroke-dashoffset: 100; opacity: 0.15; }
      88%, 100% { stroke-dashoffset: 0; opacity: 1; }
    }
    @keyframes commitIn {
      0%, 66% { opacity: 1; transform: translateX(0); }
      72%, 76% { opacity: 0; transform: translateX(-10px); }
      82%, 100% { opacity: 1; transform: translateX(0); }
    }
    .branch-line {
      stroke-dasharray: 100;
      stroke-dashoffset: 0;
      animation: drawLine 12s ease-in-out infinite;
    }
    .commit-row {
      animation: commitIn 12s ease-in-out infinite;
    }
  `;

  const body = `
    <text class="t" x="44" y="42" font-size="14.5" font-weight="700" fill="${theme.squares[3]}">$</text>
    <text class="t" x="60" y="42" font-size="14.5" font-weight="700" fill="${theme.text}">git log --graph --oneline --decorate</text>
    <g transform="translate(${W - 92}, 31)">
      <rect x="0" y="0" width="10" height="10" rx="2.5" fill="${theme.squares[1]}"/>
      <rect x="16" y="0" width="10" height="10" rx="2.5" fill="${theme.squares[2]}"/>
      <rect x="32" y="0" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
    </g>
    <line x1="40" y1="60" x2="${W - 40}" y2="60" stroke="${theme.border}" stroke-width="1"/>

    <!-- Branch graph line -->
    <line class="branch-line" pathLength="100" x1="${branchX}" y1="${firstY - 6}" x2="${branchX}" y2="${lastY - 4}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>

    ${rows.map((r) => r.svg).join('\n    ')}
  `;

  const textUsed = [titleText, ...rows.map((r) => r.textForFont)].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: 'About — git log graph',
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (8 square tiles per row)
// ---------------------------------------------------------------------------
async function renderStackCard(config, theme) {
  const W = 1280;
  const items = config.stack ?? [];
  const cols = 8;
  const rows = Math.ceil(items.length / cols);
  const padX = 44;
  const gap = 12;
  const tileW = (W - padX * 2 - gap * (cols - 1)) / cols;
  const tileH = 110;
  const startY = 74;
  const H = startY + rows * tileH + (rows - 1) * gap + 34;

  const tiles = items.map((item, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const itemsInRow = Math.min(cols, items.length - r * cols);
    const rowWidth = itemsInRow * tileW + (itemsInRow - 1) * gap;
    const rowStartX = r === rows - 1 && itemsInRow < cols ? (W - rowWidth) / 2 : padX;
    const x = rowStartX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const delay = (i * 0.06).toFixed(3);
    const iconSize = 34;
    const iconX = x + (tileW - iconSize) / 2;
    const label = item.name;
    const lines = label.length > 14 ? wrapText(label, 14, 2) : [label];
    const iconY = lines.length > 1 ? y + 17 : y + 24;
    const fontSize = lines.length > 1 ? 11.2 : label.length > 12 ? 11.5 : 12.5;
    const textSvg =
      lines.length > 1
        ? lines
            .map(
              (ln, idx) =>
                `<text class="t" x="${(x + tileW / 2).toFixed(1)}" y="${(y + 77 + idx * 15).toFixed(1)}" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="${theme.text}">${esc(ln)}</text>`
            )
            .join('\n        ')
        : `<text class="t" x="${(x + tileW / 2).toFixed(1)}" y="${(y + 84).toFixed(1)}" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="${theme.text}">${esc(label)}</text>`;

    return `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${tileW.toFixed(1)}" height="${tileH}" rx="12" fill="${theme.squares[0]}" fill-opacity="0.62" stroke="${theme.border}" stroke-width="1.2"/>
        <rect x="${(x + tileW - 14).toFixed(1)}" y="${(y + 9).toFixed(1)}" width="5" height="5" rx="1.2" fill="${theme.squares[r === 0 ? 3 : 2]}" opacity="0.8"/>
        ${renderIconSvg(item.icon, {
          x: Number(iconX.toFixed(1)),
          y: Number(iconY.toFixed(1)),
          size: iconSize,
          color: theme.squares[4],
        })}
        ${textSvg}
      </g>
    `;
  });

  // Add subtle balanced square-dot wing accents beside a centered partial final row
  const lastRowCount = items.length - (rows - 1) * cols;
  if (lastRowCount < cols) {
    const r = rows - 1;
    const y = startY + r * (tileH + gap) + tileH / 2 - 6;
    const rowWidth = lastRowCount * tileW + (lastRowCount - 1) * gap;
    const leftEdge = (W - rowWidth) / 2;
    const rightEdge = leftEdge + rowWidth;
    for (let k = 1; k <= 12; k++) {
      const lx = leftEdge - 22 - k * 24;
      const rx = rightEdge + 10 + k * 24;
      if (lx >= padX + 4) {
        tiles.unshift(
          `<rect x="${lx.toFixed(1)}" y="${y.toFixed(1)}" width="12" height="12" rx="3" fill="${theme.squares[k % 4 === 0 ? 1 : 0]}" opacity="${Math.max(0.22, 0.72 - k * 0.04).toFixed(2)}"/>`
        );
      }
      if (rx + 12 <= W - padX - 4) {
        tiles.unshift(
          `<rect x="${rx.toFixed(1)}" y="${y.toFixed(1)}" width="12" height="12" rx="3" fill="${theme.squares[k % 4 === 0 ? 1 : 0]}" opacity="${Math.max(0.22, 0.72 - k * 0.04).toFixed(2)}"/>`
        );
      }
    }
  }

  const headingLeft = 'TECH STACK';
  const headingRight = `${items.length} tools · 8 tiles per row`;

  const css = `
    @keyframes tileFlip {
      0%, 66% { opacity: 1; transform: scaleX(1); }
      72%, 77% { opacity: 0; transform: scaleX(0.06); }
      83%, 100% { opacity: 1; transform: scaleX(1); }
    }
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip 12.8s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
  `;

  const body = `
    <rect x="44" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text class="t" x="64" y="41" font-size="14" font-weight="700" fill="${theme.text}" letter-spacing="1">${esc(headingLeft)}</text>
    <text class="t" x="${W - 44}" y="41" text-anchor="end" font-size="12.5" fill="${theme.secondary}">${esc(headingRight)}</text>
    <line x1="40" y1="56" x2="${W - 40}" y2="56" stroke="${theme.border}" stroke-width="1"/>
    ${tiles.join('\n    ')}
  `;

  const textUsed = [headingLeft, headingRight, ...items.map((i) => i.name)].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: 'Tech Stack',
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (630 x 320, half width, log-scale stacked blocks)
// ---------------------------------------------------------------------------
async function renderStatsCard(stats, theme, isSample) {
  const W = 630;
  const H = 320;
  const metrics = [
    { label: 'Commits', value: stats.commits ?? 0 },
    { label: 'PRs', value: stats.pullRequests ?? 0 },
    { label: 'Issues', value: stats.issues ?? 0 },
    { label: 'Stars', value: stats.stars ?? 0 },
    { label: 'Repos', value: stats.repos ?? 0 },
  ];

  const maxRef = Math.max(10, ...metrics.map((m) => m.value));
  const maxBlocks = 10;
  const blockW = 58;
  const blockH = 11.5;
  const blockGap = 3.5;
  const pitchX = 108;
  const startX = 68;
  const baselineY = 268;

  const towers = [];
  metrics.forEach((m, col) => {
    const count =
      m.value <= 0
        ? 0
        : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / Math.log10(maxRef + 1)) * maxBlocks)));
    const x = startX + col * pitchX;
    const cx = x + blockW / 2;

    // Subtle empty background slots for visual grid consistency
    for (let b = 0; b < maxBlocks; b++) {
      const y = baselineY - (b + 1) * (blockH + blockGap);
      towers.push(
        `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[0]}" opacity="0.5"/>`
      );
    }

    // Active stacked blocks
    for (let b = 0; b < count; b++) {
      const y = baselineY - (b + 1) * (blockH + blockGap);
      const level = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.8));
      const delay = (col * 0.14 + b * 0.055).toFixed(3);
      towers.push(
        `<rect class="blk" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[level]}"/>`
      );
    }

    const topY = baselineY - count * (blockH + blockGap) - 9;
    const numDelay = (col * 0.14 + count * 0.055 + 0.04).toFixed(3);
    towers.push(
      `<text class="t num" style="animation-delay:${numDelay}s" x="${cx}" y="${Math.max(100, topY)}" text-anchor="middle" font-size="14" font-weight="700" fill="${theme.text}">${esc(String(m.value))}</text>`
    );
    towers.push(
      `<text class="t" x="${cx}" y="292" text-anchor="middle" font-size="12.5" font-weight="700" fill="${theme.secondary}">${esc(m.label)}</text>`
    );
  });

  const badgeText = isSample ? 'Sample data' : `${stats.followers ?? 0} followers`;
  const subText = isSample
    ? `Log scale · ${stats.followers ?? 0} followers`
    : 'Log scale · public activity';

  const css = `
    @keyframes dropBlock {
      0%, 66% { opacity: 1; transform: translateY(0); }
      72%, 76% { opacity: 0; transform: translateY(-22px); }
      83%, 100% { opacity: 1; transform: translateY(0); }
    }
    @keyframes fadeNum {
      0%, 66% { opacity: 1; }
      72%, 78% { opacity: 0; }
      84%, 100% { opacity: 1; }
    }
    .blk {
      animation: dropBlock 11.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .num {
      animation: fadeNum 11.5s ease-in-out infinite;
    }
  `;

  const body = `
    <rect x="40" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text class="t" x="60" y="41" font-size="14" font-weight="700" fill="${theme.text}" letter-spacing="1">STATS</text>
    <rect x="${W - 150}" y="23" width="110" height="24" rx="6" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="1"/>
    <text class="t" x="${W - 95}" y="39" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.badgeText}">${esc(badgeText)}</text>
    <line x1="36" y1="56" x2="${W - 36}" y2="56" stroke="${theme.border}" stroke-width="1"/>
    <text class="t" x="40" y="75" font-size="11.5" fill="${theme.secondary}">${esc(subText)}</text>
    <line x1="48" y1="${baselineY - 1}" x2="${W - 48}" y2="${baselineY - 1}" stroke="${theme.border}" stroke-width="1.5"/>
    ${towers.join('\n    ')}
  `;

  const textUsed = [
    'STATS',
    badgeText,
    subText,
    ...metrics.map((m) => `${m.label}${m.value}`),
  ].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: 'GitHub Stats',
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 5. CORE SKILLS CARD (630 x 320, half width, 10x10 grid = 1% per square)
// ---------------------------------------------------------------------------
async function renderCoreSkillsCard(coreSkills, theme, mode) {
  const W = 630;
  const H = 320;
  const palette = mode === 'dark' ? LANG_COLORS_DARK : LANG_COLORS_LIGHT;

  // Preserve exact manual order from profile/config.json; normalize only if sum != 100
  const rawList = (coreSkills ?? []).filter((e) => (e.percent ?? e.size ?? 0) > 0);
  const rawSum = rawList.reduce((s, e) => s + (e.percent ?? e.size ?? 0), 0);
  let percents;
  if (rawSum === 100 && rawList.every((e) => Number.isInteger(e.percent))) {
    percents = rawList.map((e) => ({ name: e.name, percent: e.percent }));
  } else {
    const exact = rawList.map((e) => {
      const val = ((e.percent ?? e.size ?? 0) / Math.max(1, rawSum)) * 100;
      return { name: e.name, floor: Math.floor(val), rem: val - Math.floor(val) };
    });
    let rem = 100 - exact.reduce((s, r) => s + r.floor, 0);
    const byRem = [...exact].sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < rem; i++) byRem[i % byRem.length].floor++;
    percents = exact.map((r) => ({ name: r.name, percent: r.floor }));
  }

  // Build 100 cells mapped sequentially row-by-row
  const cells = [];
  percents.forEach((entry, i) => {
    const color = palette[i % palette.length];
    for (let k = 0; k < entry.percent; k++) {
      cells.push(color);
    }
  });
  while (cells.length < 100) cells.push(theme.squares[0]);

  const gridX = 42;
  const gridY = 78;
  const pitch = 21;
  const sq = 17;

  const rects = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * pitch;
    const y = gridY + r * pitch;
    const delay = (i * 0.011).toFixed(3);
    rects.push(
      `<rect class="l-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${cells[i]}"/>`
    );
  }

  const legend = percents.map((entry, idx) => {
    const color = palette[idx % palette.length];
    const y = 106 + idx * 34;
    const label = entry.name.length > 15 ? entry.name.slice(0, 14) + '…' : entry.name;
    return `
      <g class="leg" style="animation-delay:${(0.18 + idx * 0.09).toFixed(2)}s">
        <rect x="296" y="${y - 11}" width="14" height="14" rx="3.5" fill="${color}"/>
        <text class="t" x="320" y="${y}" font-size="13.5" font-weight="700" fill="${theme.text}">${esc(label)}</text>
        <text class="t" x="${W - 44}" y="${y}" text-anchor="end" font-size="13.5" font-weight="700" fill="${theme.secondary}">${entry.percent}%</text>
        <line x1="296" y1="${y + 12}" x2="${W - 44}" y2="${y + 12}" stroke="${theme.border}" stroke-width="0.8" opacity="0.6"/>
      </g>
    `;
  });

  const badgeText = '1 sq = 1%';
  const css = `
    @keyframes fillSq {
      0%, 66% { opacity: 1; transform: scale(1); }
      72%, 77% { opacity: 0.08; transform: scale(0.3); }
      83%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes legIn {
      0%, 66% { opacity: 1; transform: translateX(0); }
      72%, 77% { opacity: 0; transform: translateX(8px); }
      83%, 100% { opacity: 1; transform: translateX(0); }
    }
    .l-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: fillSq 12s ease-in-out infinite;
    }
    .leg {
      animation: legIn 12s ease-in-out infinite;
    }
  `;

  const body = `
    <rect x="40" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text class="t" x="60" y="41" font-size="14" font-weight="700" fill="${theme.text}" letter-spacing="1">CORE SKILLS</text>
    <rect x="${W - 150}" y="23" width="110" height="24" rx="6" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="1"/>
    <text class="t" x="${W - 95}" y="39" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.badgeText}">${esc(badgeText)}</text>
    <line x1="36" y1="56" x2="${W - 36}" y2="56" stroke="${theme.border}" stroke-width="1"/>
    ${rects.join('\n    ')}
    <text class="t" x="${gridX}" y="301" font-size="11" fill="${theme.secondary}">10×10 grid · each square = 1%</text>
    ${legend.join('\n    ')}
  `;

  const textUsed = [
    'CORE SKILLS',
    badgeText,
    '10×10 grid · each square = 1%',
    ...percents.map((e) => `${e.name} ${e.percent}%`),
  ].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: 'Core Skills',
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280 x 308, full year graph + longest streak animation)
// ---------------------------------------------------------------------------
async function renderStreakCard(calendar, theme, isSample) {
  const W = 1280;
  const H = 308;
  const weeks = calendar?.weeks ?? [];
  const { days, longest, current, firstDate, lastDate } = computeStreaks(weeks);
  const maxCount = Math.max(1, ...days.map((d) => d.contributionCount));
  const total = calendar?.totalContributions ?? days.reduce((s, d) => s + d.contributionCount, 0);

  const gridX = 82;
  const gridY = 104;
  const pitch = 15;
  const sq = 12;

  const monthLabels = [];
  let lastMonth = '';
  let lastLabelIdx = -10;
  const cells = [];
  const longestList = [...longest.dates].sort();
  const longestIndexMap = new Map(longestList.map((d, i) => [d, i]));

  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay) {
      const m = formatMonth(firstDay.date);
      if (m !== lastMonth && wIdx < weeks.length - 1 && wIdx - lastLabelIdx >= 3) {
        lastMonth = m;
        lastLabelIdx = wIdx;
        monthLabels.push(
          `<text class="t" x="${gridX + wIdx * pitch}" y="${gridY - 14}" font-size="11" fill="${theme.secondary}">${esc(m)}</text>`
        );
      }
    }

    (week.contributionDays ?? []).forEach((day, dIdx) => {
      const x = gridX + wIdx * pitch;
      const y = gridY + dIdx * pitch;
      const lvl = computeLevel(day.contributionCount, maxCount);
      const isLongest = longestIndexMap.has(day.date);

      cells.push(
        `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${theme.squares[lvl]}"/>`
      );
      if (isLongest) {
        const idx = longestIndexMap.get(day.date);
        const delay = (idx * 0.09).toFixed(2);
        cells.push(
          `<rect class="stk-day" style="animation-delay:${delay}s" x="${x - 0.5}" y="${y - 0.5}" width="${sq + 1}" height="${sq + 1}" rx="3" fill="${theme.streak}" stroke="${theme.streakGlow}" stroke-width="1"/>`
        );
      }
    });
  });

  const badgeText = isSample ? 'Sample data' : 'Last 365 days';
  const totalRange = `${formatShortDate(firstDate)} – ${formatShortDate(lastDate)}`;
  const currentRange =
    current.length > 0
      ? `${formatShortDate(current.start)} – ${formatShortDate(current.end)}`
      : 'No active streak';
  const longestRange =
    longest.length > 0
      ? `${formatShortDate(longest.start)} – ${formatShortDate(longest.end)}`
      : 'No streak yet';

  const css = `
    @keyframes streakLit {
      0%, 60% { opacity: 1; transform: scale(1); }
      68%, 74% { opacity: 0; transform: scale(0.4); }
      82%, 100% { opacity: 1; transform: scale(1); }
    }
    .stk-day {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLit 13s ease-in-out infinite;
    }
  `;

  const panelX = 936;
  const body = `
    <rect x="44" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text class="t" x="64" y="41" font-size="14" font-weight="700" fill="${theme.text}" letter-spacing="1">CONTRIBUTIONS &amp; STREAK</text>
    <rect x="${W - 158}" y="23" width="114" height="24" rx="6" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="1"/>
    <text class="t" x="${W - 101}" y="39" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.badgeText}">${esc(badgeText)}</text>
    <line x1="40" y1="56" x2="${W - 40}" y2="56" stroke="${theme.border}" stroke-width="1"/>

    <!-- Day labels -->
    <text class="t" x="44" y="${gridY + pitch * 1 + 10}" font-size="10.5" fill="${theme.secondary}">Mon</text>
    <text class="t" x="44" y="${gridY + pitch * 3 + 10}" font-size="10.5" fill="${theme.secondary}">Wed</text>
    <text class="t" x="44" y="${gridY + pitch * 5 + 10}" font-size="10.5" fill="${theme.secondary}">Fri</text>

    <!-- Month labels & grid -->
    ${monthLabels.join('\n    ')}
    ${cells.join('\n    ')}

    <!-- Legend -->
    <g transform="translate(${gridX}, 238)">
      <rect x="0" y="0" width="11" height="11" rx="2.5" fill="${theme.streak}" stroke="${theme.streakGlow}" stroke-width="1"/>
      <text class="t" x="18" y="10" font-size="11" fill="${theme.secondary}">Longest streak highlight (${longest.length} days)</text>
    </g>
    <g transform="translate(744, 238)">
      <text class="t" x="0" y="10" font-size="11" fill="${theme.secondary}">Less</text>
      ${theme.squares
        .map(
          (c, i) => `<rect x="${36 + i * 16}" y="0" width="12" height="12" rx="2.5" fill="${c}"/>`
        )
        .join('')}
      <text class="t" x="122" y="10" font-size="11" fill="${theme.secondary}">More</text>
    </g>

    <!-- Divider -->
    <line x1="908" y1="78" x2="908" y2="272" stroke="${theme.border}" stroke-width="1"/>

    <!-- Right metrics -->
    <text class="t" x="${panelX}" y="94" font-size="11" font-weight="700" fill="${theme.secondary}" letter-spacing="0.8">TOTAL CONTRIBUTIONS</text>
    <text class="t" x="${panelX}" y="122" font-size="25" font-weight="700" fill="${theme.text}">${total.toLocaleString('en-US')}</text>
    <text class="t" x="${panelX}" y="139" font-size="11" fill="${theme.secondary}">${esc(totalRange)}</text>
    <line x1="${panelX}" y1="152" x2="${W - 44}" y2="152" stroke="${theme.border}" stroke-width="1"/>

    <text class="t" x="${panelX}" y="172" font-size="11" font-weight="700" fill="${theme.secondary}" letter-spacing="0.8">CURRENT STREAK</text>
    <text class="t" x="${panelX}" y="198" font-size="23" font-weight="700" fill="${theme.text}">${current.length} ${current.length === 1 ? 'day' : 'days'}</text>
    <text class="t" x="${panelX}" y="215" font-size="11" fill="${theme.secondary}">${esc(currentRange)}</text>
    <line x1="${panelX}" y1="227" x2="${W - 44}" y2="227" stroke="${theme.border}" stroke-width="1"/>

    <text class="t" x="${panelX}" y="246" font-size="11" font-weight="700" fill="${theme.streak}" letter-spacing="0.8">LONGEST STREAK</text>
    <text class="t" x="${panelX}" y="272" font-size="23" font-weight="700" fill="${theme.streak}">${longest.length} ${longest.length === 1 ? 'day' : 'days'}</text>
    <text class="t" x="${panelX}" y="289" font-size="11" fill="${theme.secondary}">${esc(longestRange)}</text>
  `;

  const textUsed = [
    'CONTRIBUTIONS & STREAK',
    badgeText,
    'Mon Wed Fri Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
    `Longest streak highlight (${longest.length} days)`,
    'Less More',
    'TOTAL CONTRIBUTIONS CURRENT STREAK LONGEST STREAK',
    total.toLocaleString('en-US'),
    totalRange,
    `${current.length} day days`,
    currentRange,
    `${longest.length} day days`,
    longestRange,
  ].join(' ');

  return wrapSvg({
    width: W,
    height: H,
    title: 'Contributions and Streak',
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 7. PROJECTS HEADING & INDIVIDUAL CARDS
// ---------------------------------------------------------------------------
async function renderProjectsHeading(config, theme) {
  const W = 1280;
  const H = 68;
  const count = config.projects?.length ?? 0;
  const rightText = `${count} repositories · select any card to open →`;

  const css = `
    @keyframes sqPulse {
      0%, 66% { opacity: 1; }
      74% { opacity: 0.25; }
      84%, 100% { opacity: 1; }
    }
    .mp { animation: sqPulse 11s ease-in-out infinite; }
  `;

  const body = `
    <g transform="translate(44, 24)">
      <rect class="mp" style="animation-delay:0s" x="0" y="0" width="9" height="9" rx="2" fill="${theme.squares[2]}"/>
      <rect class="mp" style="animation-delay:0.15s" x="12" y="0" width="9" height="9" rx="2" fill="${theme.squares[4]}"/>
      <rect class="mp" style="animation-delay:0.3s" x="0" y="12" width="9" height="9" rx="2" fill="${theme.squares[3]}"/>
      <rect class="mp" style="animation-delay:0.45s" x="12" y="12" width="9" height="9" rx="2" fill="${theme.squares[1]}"/>
    </g>
    <text class="t" x="78" y="40" font-size="15" font-weight="700" fill="${theme.text}" letter-spacing="1.2">SELECTED PROJECTS</text>
    <text class="t" x="${W - 44}" y="40" text-anchor="end" font-size="12.5" fill="${theme.secondary}">${esc(rightText)}</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    title: 'Selected Projects',
    theme,
    css,
    textUsed: `SELECTED PROJECTS ${rightText}`,
    body,
    radius: 14,
  });
}

async function renderProjectCard(project, index, theme, mode) {
  const W = 630;
  const H = 198;
  const langColorMap = mode === 'dark'
    ? { Shell: '#6EE2D0', Markdown: '#86B8C7', TypeScript: '#74B9FF', Python: '#FFE082', JavaScript: '#F7DC6F', HTML: '#FF9E80' }
    : { Shell: '#157A72', Markdown: '#4B6F7E', TypeScript: '#2B6CB0', Python: '#9B7500', JavaScript: '#9A7D0A', HTML: '#C05621' };
  const langColor = langColorMap[project.language] ?? theme.squares[3];

  const titleSize = project.name.length > 26 ? 15.5 : 17;
  const descLines = wrapText(project.description, 56, 2);

  // Build tags right-aligned from x = W - 40 backwards
  const tags = (project.tags ?? []).slice(0, 3);
  let tagCursor = W - 40;
  const tagSvgs = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const label = tags[i];
    const width = Math.max(48, label.length * 7.6 + 18);
    tagCursor -= width;
    tagSvgs.push(`
      <rect x="${tagCursor.toFixed(1)}" y="142" width="${width.toFixed(1)}" height="24" rx="6" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-width="1"/>
      <text class="t" x="${(tagCursor + width / 2).toFixed(1)}" y="158" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.badgeText}">${esc(label)}</text>
    `);
    tagCursor -= 8;
  }

  const stagger = (index * 0.18).toFixed(2);
  const css = `
    @keyframes cardPop {
      0%, 66% { opacity: 1; transform: translateY(0); }
      72%, 77% { opacity: 0.25; transform: translateY(6px); }
      84%, 100% { opacity: 1; transform: translateY(0); }
    }
    .p-content {
      animation: cardPop 12s ease-in-out ${stagger}s infinite;
    }
  `;

  const body = `
    <g class="p-content">
      <!-- Top strip accent -->
      <rect x="40" y="34" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
      <rect x="44" y="38" width="6" height="6" rx="1.2" fill="${theme.card}"/>
      <text class="t" x="64" y="47" font-size="${titleSize}" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>

      <!-- Corner arrow button -->
      <rect x="${W - 72}" y="28" width="32" height="28" rx="7" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text class="t" x="${W - 56}" y="47" text-anchor="middle" font-size="15" font-weight="700" fill="${theme.squares[4]}">↗</text>

      <line x1="40" y1="68" x2="${W - 40}" y2="68" stroke="${theme.border}" stroke-width="1"/>

      ${descLines
        .map(
          (line, idx) =>
            `<text class="t" x="40" y="${96 + idx * 24}" font-size="13.5" fill="${theme.secondary}">${esc(line)}</text>`
        )
        .join('\n      ')}

      <!-- Footer metadata -->
      <rect x="40" y="147" width="12" height="12" rx="3" fill="${langColor}"/>
      <text class="t" x="60" y="158" font-size="12.5" font-weight="700" fill="${theme.text}">${esc(project.language)}</text>
      ${tagSvgs.join('')}
    </g>
  `;

  const textUsed = [project.name, '↗', ...descLines, project.language, ...tags].join(' ');
  return wrapSvg({
    width: W,
    height: H,
    title: project.name,
    theme,
    css,
    textUsed,
    body,
  });
}

// ---------------------------------------------------------------------------
// 8. LINK BUTTON CARDS (300 x 84, row of 4 at 23%)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, index, theme) {
  const W = 300;
  const H = 84;
  const handle =
    link.handle.length > 22 ? link.handle.slice(0, 21) + '…' : link.handle;
  const handleFontSize = handle.length > 16 ? 10.6 : 11.5;
  const delay = (index * 0.16).toFixed(2);

  const css = `
    @keyframes dotWave {
      0%, 66% { opacity: 1; transform: scale(1); }
      72%, 77% { opacity: 0.15; transform: scale(0.4); }
      83%, 100% { opacity: 1; transform: scale(1); }
    }
    .lk-dot {
      transform-box: fill-box;
      transform-origin: center;
      animation: dotWave 11s ease-in-out ${delay}s infinite;
    }
  `;

  const body = `
    <rect x="18" y="18" width="48" height="48" rx="11" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    ${renderIconSvg(link.icon, {
      x: 30,
      y: 30,
      size: 24,
      color: theme.squares[4],
    })}
    <text class="t" x="80" y="38" font-size="15" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
    <text class="t" x="80" y="57" font-size="${handleFontSize}" fill="${theme.secondary}">${esc(handle)}</text>
    <rect class="lk-dot" x="${W - 30}" y="22" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
  `;

  return wrapSvg({
    width: W,
    height: H,
    title: `${link.label} — ${link.handle}`,
    theme,
    css,
    textUsed: `${link.label} ${handle}`,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280 x 96)
// ---------------------------------------------------------------------------
async function renderFooterCard(theme) {
  const W = 1280;
  const H = 96;
  const totalSquares = 28;
  const startX = 356;
  const pitch = 20;
  const sq = 14;
  const barY = 41;

  const barSquares = [];
  for (let i = 0; i < totalSquares; i++) {
    const x = startX + i * pitch;
    const delay = (i * 0.045).toFixed(3);
    const lvl = i < 7 ? 1 : i < 14 ? 2 : i < 22 ? 3 : 4;
    barSquares.push(
      `<rect x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[0]}"/>`
    );
    barSquares.push(
      `<rect class="f-sq" style="animation-delay:${delay}s" x="${x}" y="${barY}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[lvl]}"/>`
    );
  }

  const css = `
    @keyframes pushFill {
      0%, 66% { opacity: 1; transform: scale(1); }
      72%, 77% { opacity: 0; transform: scale(0.35); }
      82%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes statusPop {
      0%, 66% { opacity: 1; }
      72%, 82% { opacity: 0.18; }
      89%, 100% { opacity: 1; }
    }
    .f-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: pushFill 10.8s ease-in-out infinite;
    }
    .f-status {
      animation: statusPop 10.8s ease-in-out infinite;
    }
  `;

  const body = `
    <text class="t" x="44" y="53" font-size="14.5" font-weight="700" fill="${theme.squares[3]}">$</text>
    <text class="t" x="62" y="53" font-size="14.5" font-weight="700" fill="${theme.text}">git push origin main</text>
    ${barSquares.join('\n    ')}
    <g class="f-status">
      <rect x="1032" y="40" width="16" height="16" rx="4" fill="${theme.squares[4]}"/>
      <path d="M1036 48l3 3 5.5-5.5" fill="none" stroke="${theme.card}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <text class="t" x="${W - 44}" y="53" text-anchor="end" font-size="14" font-weight="700" fill="${theme.squares[4]}">Everything up-to-date</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    title: 'git push origin main — Everything up-to-date',
    theme,
    css,
    textUsed: '$ git push origin main Everything up-to-date',
    body,
    radius: 14,
  });
}

function buildPicture(name, alt, width = '100%') {
  // Using #gh-*-mode-only fragments so cards follow GitHub's data-color-mode theme toggle
  // even when the visitor's OS appearance differs (workaround for GitHub's <themed-picture> bug).
  return `<img alt="${esc(alt)}" src="profile/cards/${name}-dark.svg#gh-dark-mode-only" width="${width}"><img alt="${esc(alt)}" src="profile/cards/${name}-light.svg#gh-light-mode-only" width="${width}">`;
}

function buildReadme(config) {
  const proj = config.projects ?? [];
  const links = config.links ?? [];

  const projectRows = [];
  for (let i = 0; i < proj.length; i += 2) {
    const a = proj[i];
    const b = proj[i + 1];
    const linkA = `<a href="${esc(a.url)}">\n${buildPicture(`project-${i + 1}`, `${a.name} — ${a.description}`, '49%')}\n</a>`;
    const linkB = b
      ? `\n<a href="${esc(b.url)}">\n${buildPicture(`project-${i + 2}`, `${b.name} — ${b.description}`, '49%')}\n</a>`
      : '';
    projectRows.push(`<p align="center">\n${linkA}${linkB}\n</p>`);
  }

  const linkButtons = links
    .map(
      (link) =>
        `<a href="${esc(link.url)}">\n${buildPicture(`link-${slugify(link.label)}`, `${link.label} (${link.handle})`, '23%')}\n</a>`
    )
    .join('\n');

  return `<p align="center">
${buildPicture('header', `${config.shortName} — ${config.role}`, '100%')}
</p>

<p align="center">
${buildPicture('about', `About ${config.shortName} as a git log graph`, '100%')}
</p>

<p align="center">
${buildPicture('stack', `Tech stack: ${(config.stack ?? []).map((s) => s.name).join(', ')}`, '100%')}
</p>

<p align="center">
${buildPicture('stats', `GitHub stats for ${config.username}`, '49%')}
${buildPicture('languages', `Core skills: ${(config.coreSkills ?? []).map((s) => s.name).join(', ')}`, '49%')}
</p>

<p align="center">
${buildPicture('streak', `Contribution graph and streak for ${config.username}`, '100%')}
</p>

<p align="center">
${buildPicture('projects-heading', 'Selected projects heading', '100%')}
</p>

${projectRows.join('\n\n')}

<p align="center">
${linkButtons}
</p>

<p align="center">
${buildPicture('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

function slugify(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const { data: gh, isSample } = await loadGithubData(config.username);
  const avatarPath = path.resolve(ROOT, config.avatar);
  const portrait = await loadPortraitLevels(avatarPath);

  if (!portrait) {
    console.warn(`Avatar not found at ${config.avatar}; using geometric placeholder grid.`);
  }

  await rm(CARDS_DIR, { recursive: true, force: true });
  await mkdir(CARDS_DIR, { recursive: true });

  const validationResults = [];

  async function save(name, svg) {
    const filePath = path.join(CARDS_DIR, `${name}.svg`);
    const result = validateSvg(svg, `${name}.svg`);
    validationResults.push(result);
    if (!result.ok) {
      throw new Error(`Invalid SVG ${name}.svg: ${result.errors.join('; ')}`);
    }
    await writeFile(filePath, svg, 'utf8');
  }

  for (const mode of ['light', 'dark']) {
    const theme = config.palette[mode];
    await save(`header-${mode}`, await renderHeaderCard(config, theme, mode, portrait));
    await save(`about-${mode}`, await renderAboutCard(config, theme));
    await save(`stack-${mode}`, await renderStackCard(config, theme));
    await save(`stats-${mode}`, await renderStatsCard(gh.stats, theme, isSample));
    await save(
      `languages-${mode}`,
      await renderCoreSkillsCard(config.coreSkills, theme, mode)
    );
    await save(`streak-${mode}`, await renderStreakCard(gh.calendar, theme, isSample));
    await save(`projects-heading-${mode}`, await renderProjectsHeading(config, theme));

    for (let i = 0; i < (config.projects ?? []).length; i++) {
      await save(
        `project-${i + 1}-${mode}`,
        await renderProjectCard(config.projects[i], i, theme, mode)
      );
    }

    for (let i = 0; i < (config.links ?? []).length; i++) {
      const link = config.links[i];
      await save(`link-${slugify(link.label)}-${mode}`, await renderLinkCard(link, i, theme));
    }

    await save(`footer-${mode}`, await renderFooterCard(theme));
  }

  const readme = buildReadme(config);
  await writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered & validated ${validationResults.length} SVG cards into profile/cards/ ` +
      `(${isSample ? 'sample data labeled' : 'live GitHub data'}).`
  );
  console.log(`Updated ${path.relative(ROOT, README_PATH)}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
