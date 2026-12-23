import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'web', 'dist');
const previewDir = path.join(repoRoot, 'web', 'preview');
const port = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const ALLOWED_IMAGE_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'fastly.jsdelivr.net',
  'gcore.jsdelivr.net',
  'raw.githubusercontent.com',
  'annalozar6-wanglala.github.io',
  'openaccess-cdn.clevelandart.org',
  'cn.bing.com',
  'www.bing.com',
  's.cn.bing.net',
  'th.bing.com',
  'mm.bing.net',
  'upload.wikimedia.org'
]);

const DAILY_EDITION_BASES = [
  'https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/',
  'https://fastly.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/',
  'https://gcore.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/',
  'https://raw.githubusercontent.com/annalozar6-wanglala/neo2-eink-calendar/daily-edition/'
];

const AI_KEYWORDS_RE = /(AI|大模型|LLM|GPT|Claude|Gemini|DeepSeek|OpenAI|Anthropic|英伟达|NVIDIA|算力|智能体|Agent|机器人|芯片|开源|模型|算法|科技|苹果|华为|谷歌|微软|特斯拉|量子|具身|多模态|推理|编程|Cursor|Copilot|Qwen|千问|豆包|Kimi|Manus)/i;

const cache = {
  news: { ts: 0, data: null },
  gallery: { ts: 0, data: null }
};

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const result = [];
  Object.keys(ifaces).forEach((name) => {
    const list = ifaces[name] || [];
    list.forEach((addr) => {
      if (addr.family === 'IPv4' && !addr.internal) {
        result.push({ name, address: addr.address });
      }
    });
  });
  return result;
}

function resolveSafeFile(baseDir, relPath) {
  const normalized = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.resolve(baseDir, normalized);
  if (!full.startsWith(path.resolve(baseDir))) {
    return null;
  }
  return full;
}

async function fetchWithTimeout(url, timeoutMs = 5500, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 Neo2Calendar/2.0', ...headers }
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xmlText, sourceName, maxItems = 12) {
  const items = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRe.exec(xmlText)) !== null && items.length < maxItems) {
    const block = match[1];
    const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkM = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const dateM = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
    const descM = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const title = decodeXmlEntities(titleM ? titleM[1] : '');
    const link = decodeXmlEntities(linkM ? linkM[1] : '');
    const pubDate = dateM ? decodeXmlEntities(dateM[1]) : '';
    const rawDesc = descM ? decodeXmlEntities(descM[1]) : '';
    const summary = rawDesc.length > 96 ? `${rawDesc.slice(0, 96).trim()}…` : rawDesc;
    if (title) {
      items.push({ title, link, pubDate, summary, source: sourceName });
    }
  }
  return items;
}

function formatTimeShort(pubDate) {
  if (!pubDate) return '今日';
  const ms = Date.parse(pubDate);
  if (!Number.isFinite(ms)) return '今日';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function fetchAggregatedAiNews() {
  const now = Date.now();
  if (cache.news.data && (now - cache.news.ts) < 15 * 60 * 1000) {
    return cache.news.data;
  }

  const results = await Promise.allSettled([
    fetchWithTimeout('https://www.qbitai.com/feed', 5000).then((r) => (r.ok ? r.text() : '')),
    fetchWithTimeout('https://www.ithome.com/rss/', 5000).then((r) => (r.ok ? r.text() : '')),
    fetchWithTimeout('https://sspai.com/feed', 5000).then((r) => (r.ok ? r.text() : '')),
    fetchWithTimeout('https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&numericFilters=points%3E35&hitsPerPage=6', 5000)
      .then((r) => (r.ok ? r.json() : null))
  ]);

  const combined = [];
  const seen = new Set();

  const pushUnique = (item, tag) => {
    const clean = String(item.title || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    combined.push({
      id: `${item.source}-${combined.length}`,
      title: clean,
      summary: item.summary || '',
      source: item.source,
      tag,
      timeLabel: formatTimeShort(item.pubDate),
      link: item.link || ''
    });
  };

  // 1. QbitAI (量子位 — dedicated Chinese AI media)
  if (results[0].status === 'fulfilled' && results[0].value) {
    parseRssItems(results[0].value, '量子位', 6).forEach((it) => pushUnique(it, 'AI'));
  }

  // 2. IT之家 (filter AI/chip/tech first, fallback to top headlines)
  if (results[1].status === 'fulfilled' && results[1].value) {
    const itAll = parseRssItems(results[1].value, 'IT之家', 24);
    const itAi = itAll.filter((it) => AI_KEYWORDS_RE.test(it.title)).slice(0, 6);
    const chosen = itAi.length >= 3 ? itAi : itAll.slice(0, 5);
    chosen.forEach((it) => pushUnique(it, AI_KEYWORDS_RE.test(it.title) ? 'AI' : '科技'));
  }

  // 3. 少数派 (SSPai)
  if (results[2].status === 'fulfilled' && results[2].value) {
    parseRssItems(results[2].value, '少数派', 4).forEach((it) => pushUnique(it, '效率'));
  }

  // 4. Hacker News AI/Tech
  if (results[3].status === 'fulfilled' && results[3].value && Array.isArray(results[3].value.hits)) {
    results[3].value.hits.slice(0, 4).forEach((hit) => {
      if (hit && hit.title) {
        pushUnique({
          title: hit.title,
          source: 'HN',
          pubDate: hit.created_at,
          link: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`
        }, '全球AI');
      }
    });
  }

  // Interleave Chinese AI sources nicely so top 3 on home screen are diverse & high-signal
  const qbit = combined.filter((x) => x.source === '量子位');
  const it = combined.filter((x) => x.source === 'IT之家');
  const others = combined.filter((x) => x.source !== '量子位' && x.source !== 'IT之家');
  const interleaved = [];
  const maxLen = Math.max(qbit.length, it.length, others.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (qbit[i]) interleaved.push(qbit[i]);
    if (it[i]) interleaved.push(it[i]);
    if (others[i]) interleaved.push(others[i]);
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    items: interleaved.slice(0, 16)
  };
  if (payload.items.length > 0) {
    cache.news = { ts: now, data: payload };
  }
  return payload;
}

async function fetchDailyGalleryList(force = false) {
  const now = Date.now();
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  if (!force && cache.gallery.data && cache.gallery.date === todayStr && (now - cache.gallery.ts) < 30 * 60 * 1000) {
    return cache.gallery.data;
  }

  // Optional local dev override: if .daily-edition-out/daily.json exists locally, serve it directly
  const localManifestPath = path.join(repoRoot, '.daily-edition-out', 'daily.json');
  if (fs.existsSync(localManifestPath)) {
    try {
      const localJson = JSON.parse(fs.readFileSync(localManifestPath, 'utf8'));
      if (Array.isArray(localJson.items) && localJson.items.length > 0) {
        const items = localJson.items.map((it, idx) => ({
          ...it,
          id: it.id || `local-ai-${idx}`,
          isAiEdition: true,
          fit: it.fit || 'cover',
          imageUrl: `/daily-edition-local/${String(it.imagePath || '').replace(/^\/+/, '')}`
        }));
        const payload = { updatedAt: new Date().toISOString(), date: localJson.date || todayStr, source: 'local-ai-edition', items };
        cache.gallery = { ts: now, date: todayStr, data: payload };
        return payload;
      }
    } catch {
      // ignore invalid local file
    }
  }

  const refs = [`daily-${todayStr}`, 'daily-edition'];
  const prefixes = [
    'https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@',
    'https://fastly.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@'
  ];
  for (const ref of refs) {
    for (const prefix of prefixes) {
      const base = `${prefix}${ref}/`;
      try {
        const res = await fetchWithTimeout(`${base}daily.json`, 8000);
        if (!res.ok) continue;
        const manifest = await res.json();
        if (manifest && Array.isArray(manifest.items) && manifest.items.length > 0) {
          const items = manifest.items
            .map((it, idx) => {
              const rel = String(it.imagePath || '').replace(/^\/+/, '');
              const target = rel ? `${base}${rel}` : it.imageUrl;
              if (!target && !it.imageDataUrl) return null;
              return {
                ...it,
                id: it.id || `ai-${idx}`,
                isAiEdition: true,
                fit: it.fit || 'cover',
                imageUrl: target ? `/api/preview/image?url=${encodeURIComponent(target)}` : '',
                fallbackImageUrls: rel ? prefixes.map((p) => `${p}${ref}/${rel}`) : (target ? [target] : [])
              };
            })
            .filter(Boolean);
          if (items.length > 0) {
            const payload = {
              updatedAt: new Date().toISOString(),
              date: manifest.date || todayStr,
              source: 'ai-daily-edition',
              items
            };
            cache.gallery = { ts: now, date: todayStr, data: payload };
            return payload;
          }
        }
      } catch {
        // try next mirror
      }
    }
  }

  return {
    updatedAt: new Date().toISOString(),
    date: todayStr,
    items: []
  };
}

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Error: web/dist/index.html not found. Run `npm --prefix web run build` first.');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://localhost:${port}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, service: 'neo2-eink-calendar-preview', distDir: 'web/dist' }));
    return;
  }

  if (pathname === '/api/preview/news') {
    try {
      const payload = await fetchAggregatedAiNews();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'max-age=300' });
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ updatedAt: new Date().toISOString(), items: [], error: err.message }));
    }
    return;
  }

  if (pathname === '/api/preview/gallery') {
    try {
      const force = urlObj.searchParams.get('force') === '1';
      const payload = await fetchDailyGalleryList(force);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'max-age=600' });
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ updatedAt: new Date().toISOString(), items: [], error: err.message }));
    }
    return;
  }

  if (pathname === '/api/preview/image') {
    const targetRaw = urlObj.searchParams.get('url') || '';
    try {
      const targetUrl = new URL(targetRaw);
      if (targetUrl.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(targetUrl.hostname)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Image host not allowed');
        return;
      }
      const imgRes = await fetchWithTimeout(targetUrl.toString(), 8000);
      if (!imgRes.ok) {
        res.writeHead(imgRes.status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Upstream image error');
        return;
      }
      const contentType = String(imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!contentType.startsWith('image/')) {
        res.writeHead(415, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Unsupported media type');
        return;
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.byteLength > 4 * 1024 * 1024) {
        res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Image too large');
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400'
      });
      res.end(buf);
    } catch {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Image proxy failed');
    }
    return;
  }

  let filePath = null;
  if (pathname.startsWith('/daily-edition-local/')) {
    filePath = resolveSafeFile(path.join(repoRoot, '.daily-edition-out'), pathname.slice('/daily-edition-local/'.length));
  } else if (pathname.startsWith('/preview/')) {
    filePath = resolveSafeFile(previewDir, pathname.slice('/preview/'.length));
  } else {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    filePath = resolveSafeFile(distDir, rel);
  }

  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, '0.0.0.0', () => {
  const ips = getLanIpv4Addresses();
  console.log('\n==============================================================');
  console.log(' Neo 2 E-Ink Calendar Preview Server (web/dist + Live Feeds)');
  console.log('==============================================================');
  console.log(` PC Device Simulator : http://localhost:${port}/preview/device-frame.html`);
  console.log(` Local Full-Bleed    : http://localhost:${port}/`);
  ips.forEach((ip) => {
    console.log(` LAN (${ip.name}) : http://${ip.address}:${port}/`);
  });
  console.log(` Live AI News API    : http://localhost:${port}/api/preview/news`);
  console.log(` Live Daily Art API  : http://localhost:${port}/api/preview/gallery`);
  console.log(` Health Check        : http://localhost:${port}/health`);
  console.log('--------------------------------------------------------------');
  console.log(' Press Ctrl+C to stop the preview server.');
  console.log('==============================================================\n');
});
