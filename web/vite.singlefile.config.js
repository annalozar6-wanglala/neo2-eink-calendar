import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function emitSelfContainedHtmlPlugin() {
  return {
    name: 'neo2-singlefile-emit',
    apply: 'build',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist-single');
      const files = fs.readdirSync(outDir);
      const jsFile = files.find((f) => f.endsWith('.js'));
      const cssFile = files.find((f) => f.endsWith('.css'));

      if (!jsFile) {
        throw new Error('Singlefile build failed: missing emitted IIFE JS bundle');
      }

      const rawJs = fs.readFileSync(path.join(outDir, jsFile), 'utf8');
      const rawCss = cssFile ? fs.readFileSync(path.join(outDir, cssFile), 'utf8') : '';

      // Escape any literal closing script tag before computing SHA-256 CSP digest
      const safeJs = rawJs.replace(/<\/script/gi, '<\\/script');
      const safeCss = rawCss.replace(/<\/style/gi, '<\\/style');
      const sha256 = crypto.createHash('sha256').update(safeJs, 'utf8').digest('base64');

      const csp = [
        "default-src 'self'",
        `script-src 'sha256-${sha256}'`,
        "style-src 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://api.open-meteo.com https:",
        "frame-src 'none'"
      ].join('; ');

      const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <title>Neo 2 墨水屏台历（单文件离线版）</title>
  <style>${safeCss}</style>
</head>
<body>
  <noscript>
    <div style="padding:24px;font-family:serif;color:#000;background:#fff;line-height:1.8;border:2px solid #000;margin:16px;">
      <h2 style="margin:0 0 8px 0;">Neo 2 墨水屏台历需要启用 JavaScript</h2>
      <p style="margin:0;">Android 自带「HTML 查看器」默认禁用 JavaScript，无法直接渲染动态日历。请安装 Phase 2 专属台历 APK，或改用支持脚本的浏览器打开。</p>
    </div>
  </noscript>
  <div id="app"></div>
  <script>${safeJs}</script>
</body>
</html>
`;

      fs.writeFileSync(path.join(outDir, 'neo2-calendar.html'), html, 'utf8');

      // Remove intermediate bundle files so dist-single contains only the single self-contained HTML
      for (let i = 0; i < files.length; i += 1) {
        const f = files[i];
        if (f !== 'neo2-calendar.html') {
          fs.rmSync(path.join(outDir, f), { recursive: true, force: true });
        }
      }
    }
  };
}

export default defineConfig({
  base: './',
  build: {
    target: 'chrome74',
    outDir: 'dist-single',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    sourcemap: false,
    lib: {
      entry: path.resolve(__dirname, 'src/main.js'),
      name: 'Neo2CalendarApp',
      formats: ['iife'],
      fileName: () => 'bundle.iife.js'
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: 'bundle.[ext]'
      }
    }
  },
  plugins: [emitSelfContainedHtmlPlugin()]
});
