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
  '.ico': 'image/x-icon'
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

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Error: web/dist/index.html not found. Run `npm --prefix web run build` first.');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://localhost:${port}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, service: 'neo2-eink-calendar-preview', distDir: 'web/dist' }));
    return;
  }

  let filePath = null;
  if (pathname.startsWith('/preview/')) {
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
  console.log(' Neo 2 E-Ink Calendar Preview Server (web/dist)');
  console.log('==============================================================');
  console.log(` PC Device Simulator : http://localhost:${port}/preview/device-frame.html`);
  console.log(` Local Full-Bleed    : http://localhost:${port}/`);
  ips.forEach((ip) => {
    console.log(` LAN (${ip.name}) : http://${ip.address}:${port}/`);
  });
  console.log(` Health Check        : http://localhost:${port}/health`);
  console.log('--------------------------------------------------------------');
  console.log(' Press Ctrl+C to stop the preview server.');
  console.log('==============================================================\n');
});
