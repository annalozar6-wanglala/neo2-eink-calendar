import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const srcDir = path.join(repoRoot, 'web', 'dist');
const dstDir = path.join(repoRoot, 'android-shell', 'app', 'src', 'main', 'assets', 'web');

if (!fs.existsSync(path.join(srcDir, 'index.html'))) {
  console.error('[sync:android] Error: web/dist/index.html not found. Run `npm --prefix web run build` first.');
  process.exit(1);
}

fs.rmSync(dstDir, { recursive: true, force: true });
fs.mkdirSync(dstDir, { recursive: true });

let fileCount = 0;
let totalBytes = 0;

function copyRecursive(from, to) {
  const entries = fs.readdirSync(from, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(from, entry.name);
    const dstPath = path.join(to, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(dstPath, { recursive: true });
      copyRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      fileCount += 1;
      totalBytes += fs.statSync(dstPath).size;
    }
  }
}

copyRecursive(srcDir, dstDir);

if (!fs.existsSync(path.join(dstDir, 'index.html'))) {
  console.error('[sync:android] Verification failed: index.html missing in Android assets.');
  process.exit(1);
}

const kb = (totalBytes / 1024).toFixed(1);
console.log(`[sync:android] Synced ${fileCount} files (${kb} KB) -> android-shell/app/src/main/assets/web/`);
