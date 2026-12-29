import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const PORT = Number(process.env.PORT || 4173);

function slugify(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildHtml(config) {
  const projects = config.projects ?? [];
  const links = config.links ?? [];

  const renderSection = (mode) => {
    const projectRows = [];
    for (let i = 0; i < projects.length; i += 2) {
      const a = projects[i];
      const b = projects[i + 1];
      projectRows.push(`
        <div class="row pair">
          <a href="${a.url}" target="_blank" rel="noreferrer"><img src="/cards/project-${i + 1}-${mode}.svg" alt="${a.name}"></a>
          ${b ? `<a href="${b.url}" target="_blank" rel="noreferrer"><img src="/cards/project-${i + 2}-${mode}.svg" alt="${b.name}"></a>` : ''}
        </div>
      `);
    }

    const linkRow = links
      .map(
        (l) =>
          `<a href="${l.url}" target="_blank" rel="noreferrer"><img src="/cards/link-${slugify(l.label)}-${mode}.svg" alt="${l.label}"></a>`
      )
      .join('\n');

    return `
      <section class="gh-readme ${mode}">
        <div class="gh-bar">
          <span class="dot"></span>
          <span>${config.username} / README.md</span>
          <span class="mode-pill">${mode === 'dark' ? 'Dark mode' : 'Light mode'}</span>
        </div>
        <div class="stack">
          <div class="row full"><img src="/cards/header-${mode}.svg" alt="Header"></div>
          <div class="row full"><img src="/cards/about-${mode}.svg" alt="About"></div>
          <div class="row full"><img src="/cards/stack-${mode}.svg" alt="Tech Stack"></div>
          <div class="row pair">
            <img src="/cards/stats-${mode}.svg" alt="Stats">
            <img src="/cards/languages-${mode}.svg" alt="Core Skills">
          </div>
          <div class="row full"><img src="/cards/streak-${mode}.svg" alt="Streak"></div>
          <div class="row full"><img src="/cards/projects-heading-${mode}.svg" alt="Projects heading"></div>
          ${projectRows.join('\n')}
          <div class="row links">${linkRow}</div>
          <div class="row full"><img src="/cards/footer-${mode}.svg" alt="Footer"></div>
        </div>
      </section>
    `;
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.shortName} — GitHub Profile README Preview (Dark)</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 60px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #070d0e;
      color: #edf7f6;
    }
    .toolbar {
      max-width: 900px;
      margin: 0 auto 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .toolbar h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .badge {
      font-size: 12px;
      font-weight: 600;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid #1b3033;
      background: #0b1516;
      color: #6ee2d0;
    }
    .canvas {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .gh-readme {
      width: 100%;
      max-width: 896px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #30363d;
      background: #0d1117;
      color: #e6edf3;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    }
    .gh-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 18px;
      font-size: 13px;
      font-weight: 600;
      border-bottom: 1px solid #30363d;
      background: #161b22;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      background: #27a89b;
    }
    .mode-pill {
      margin-left: auto;
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(110, 226, 208, 0.14);
      color: #6ee2d0;
    }
    .stack {
      padding: 24px 32px 32px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 1.5%;
    }
    .row.full img { width: 100%; display: block; }
    .row.pair > img, .row.pair > a { width: 49%; display: block; }
    .row.pair a img { width: 100%; display: block; }
    .row.links { gap: 2%; }
    .row.links > a { width: 23%; display: block; }
    .row.links a img { width: 100%; display: block; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>GitHub Profile README Preview (896px width)</h1>
    <span class="badge">Dark theme only</span>
  </div>
  <main class="canvas">
    ${renderSection('dark')}
  </main>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = (req.url || '/').split('?')[0];
    if (reqUrl === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (reqUrl === '/' || reqUrl === '/index.html') {
      const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHtml(config));
      return;
    }

    if (reqUrl.startsWith('/cards/')) {
      const fileName = path.basename(reqUrl);
      if (!fileName.endsWith('.svg')) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const svg = await readFile(path.join(CARDS_DIR, fileName));
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(svg);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500);
    res.end(err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://localhost:${PORT}`);
});
