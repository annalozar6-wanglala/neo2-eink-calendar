# Neo 2 墨水屏桌面万年历 (`neo2-eink-calendar`)

将闲置的 **iReader Neo 2**（6 寸 300 PPI E Ink Carta 1300）改造成「当代东方纸本 × 瑞士网格」桌面台历与可扩展信息终端。

## 已实现功能（Phase 1 + Phase 2）

- **日历主屏**：300 PPI 固定槽位大号时钟、公农历/24 节气/法定节假日调休（2025/2026 国务院数据）、周末与节假日高亮、月相与年度进度条、5 天天气（含昨天对比，默认武汉）、AI 科技速览与待办预览。
- **待办**：3 日日程视野 + 触控待办清单（本地原子持久化 + JSON 备份导入导出 + 预留 Phase 3 乐观并发同步协议）。
- **简报**：报纸版式 AI & 科技每日简报（量子位 / IT之家 / 少数派 / HN 聚合，支持来源筛选与摘要阅读）。
- **画报**：单向历风格 + **每日 AI 纸本画报（DeepSeek 文学策展 + Gemini 墨水屏专绘，自动混搭黑白木刻 / 极简水墨 / 钢笔线描 / 瑞士海报）** + 12 幅馆藏木刻水墨名作 + 6 幅离线 300 PPI 矢量版画 + 天文月相 + 黄历宜忌。
- **Phase 2 专属 Android Kiosk APK (`android-shell/`)**：
  - `WebViewAssetLoader` 离线内嵌全量前端，断网冷启动秒开；
  - 内置 `NativeFeedProxy` 同源代理，无需自建服务器即可在 Neo 2 上直接拉取 **量子位/IT之家/少数派/HN 简报** 与 **Bing/Wikimedia 高清画报**（零 Canvas 跨域污染）；
  - 全屏沉浸防误触（双击返回退出）、屏幕常亮、**物理方向锁定**（竖屏/横屏/自动）、**夜间省电策略**（全天常亮 / 夜间降暗 / 夜间允许休眠）；
  - Android Keystore (`EncryptedSharedPreferences`) 隔离存储 Phase 3 HTTPS 后端凭据。

## 本机开发与局域网预览（仅需 Node.js）

```powershell
# 运行前端测试、双模式构建、产物校验、并同步至 Android assets
npm --prefix web test
npm --prefix web run build
npm --prefix web run test:artifacts
npm --prefix web run sync:android

# 启动局域网预览服务（PC 模拟器 + Neo 2 浏览器实测）
npm --prefix web run preview:lan
```

## 零本机 Java 环境：通过 GitHub Actions 一键编译 APK

本仓库已配置 [.github/workflows/build-apk.yml](.github/workflows/build-apk.yml)：

1. 在 GitHub 新建一个私有（或公开）仓库并将本项目推送至 `main` 分支：
   ```powershell
   git remote add origin https://github.com/<你的用户名>/neo2-eink-calendar.git
   git push -u origin main
   ```
2. 打开 GitHub 仓库的 **Actions** 页签，等待 **Build Neo 2 E-Ink Calendar APK** 运行完成（自动执行前端单测 + 产物校验 + Android JVM 单测 + Android Lint + APK 打包）。
3. 在页面底部 **Artifacts** 下载 `neo2-eink-calendar-apk`，解压得到 `.apk` 文件。

### （可选推荐）配置固定签名，后续覆盖升级不丢待办

未配置 Secret 时会自动产出 `neo2-eink-calendar-debug.apk`（开箱即可安装体验）；若希望未来每次更新 APK 都能**直接覆盖安装不丢失本地待办**，只需在任意有 `keytool` 的机器（或 GitHub Codespaces）生成一次密钥并填入仓库 **Settings → Secrets and variables → Actions**：

```bash
keytool -genkeypair -v -keystore neo2-release.jks -alias neo2 \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 neo2-release.jks
```

添加 4 个 Repository Secrets：
- `NEO2_KEYSTORE_BASE64`（上面的 base64 字符串）
- `NEO2_KEYSTORE_PASSWORD`
- `NEO2_KEY_ALIAS`（例如 `neo2`）
- `NEO2_KEY_PASSWORD`

重新触发 Workflow 后将自动产出正式签名版 `neo2-eink-calendar-release.apk`。

## 每日 AI 纸本画报配置（DeepSeek + Gemini · 零服务器方案）

本仓库已配置 [.github/workflows/daily-gallery.yml](.github/workflows/daily-gallery.yml)，每天北京时间 **06:30** 自动根据武汉实时天气、农历节气、月相、周末/节假日状态与今日科技风向，调用 DeepSeek 策展文案与画稿提示词、调用 Gemini 生成 300 PPI 纯白底高反差黑白插画，并发布至独立 `daily-edition` 分支供 Neo 2 通过国内直连 CDN 秒开。

### 开启步骤（只需配 2 个 Secret）

1. 确保仓库为 **Public（公开）**（`cdn.jsdelivr.net` 需要公开仓库才能免密直连分发图片）。
2. 打开仓库 **Settings → Secrets and variables → Actions → New repository secret**，添加：
   - `DEEPSEEK_API_KEY`：DeepSeek API Key（用于每日文学选句、短札创作与墨水屏画稿导演；若未填则自动回退到 Gemini 文本模型）
   - `GEMINI_API_KEY`：Google AI Studio Gemini API Key（用于原生生成 5:4 纯白底纸本黑白画稿）
3. 进入仓库 **Actions → Generate Daily AI E-Ink Gallery → Run workflow** 手动触发一次，约 30 秒即可看到今日 2 幅自动混搭画报发布完成！

## 安装到 iReader Neo 2

1. 用 USB 数据线连接 Neo 2 到电脑，在阅读器端选择「文件传输（MTP）」。
2. 将 `.apk` 文件复制到 `Neo 2\内部共享存储空间\Download\` 目录。
3. 在 Neo 2 文件管理中找到该 `.apk` 点击安装即可（首次需允许未知来源安装）。
