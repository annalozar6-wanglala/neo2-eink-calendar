# Spec (Rev 3 — Frozen Final): iReader Neo 2 300 PPI 墨水屏桌面万年历与可扩展终端 (`neo2-eink-calendar`)

> **Status**: **FROZEN FOR PHASE 1 EXECUTION** (Jointly architected by Gemini 4 Neon & reviewed across 2 rounds by GPT 6.3 Astra)  
> **Tier**: L3 (Cross-module architecture: E-Ink Web UI + Android WebView Kiosk Shell + Java Spring Boot Extensible Backend)  
> **Target Hardware**: iReader Neo 2 (6" E Ink Carta 1300, 1448×1072, 300 PPI, 有效显示区 `90.6 × 122.4 mm`, 16-level grayscale, SmartOS / Android 10–11, 2GB RAM, Wi-Fi, touchscreen, speaker, dual-color frontlight, 1700mAh battery)  
> **Project Workspace**: `C:\Users\96234\.gemini\antigravity\scratch\neo2-eink-calendar`  
> **Round 2 Final Freeze Notes (Closing Remaining 4 Contract Items)**:
> - **Todo Three-Way Conflict & Idempotency (B5)**: 每条 `pendingMutation` 保存不可变 `baseValues`；同 `todoId` 严格串行并支持离线合并与确认后重基准；`POST/PATCH/DELETE` 全链路统一 `X-Operation-Id` 幂等与单调版本防回退守卫；冲突态及候选值持久化跨重启恢复。
> - **Single Android Proxy Path & WebView JS (B1/B2)**: 删除冲突的 `fetchBackend` 与 Android 内存 Token 描述；Android 正式模式统一走 `proxyBackendRequest` + 异步回传 `window.__neoOnProxyResponse(resJson)`（图片 Base64 上限 2MB）；Keystore 凭据绑定 `backendOrigin` 且禁止跨源重定向携带认证；明确开启 `setJavaScriptEnabled(true)`。
> - **Per-Build CSP & Sub-path Assets (B2/B6)**: 标准构建采用相对路径 `base: './'` + 严格 `script-src 'self'`；单文件构建自动为内联经典 `<script>` 注入精确 `'sha256-...'` 哈希（不放宽 Android CSP）。
> - **Native Runtime State Push & Cancellable Redraw (B7/B8)**: Bridge 新增 `getRuntimeState()` 与 `window.__neoOnRuntimeStateChange(stateJson)`；明确 `BACKGROUND > NIGHT_* > ACTIVE` 优先级、可取消重绘任务与番茄钟单次提醒幂等。

---

## 1. Goal & Non-Goals

### 1.1 Goals
1. **300 PPI 桌面可读性优先的纸本美学**：采用 **“当代东方纸本 × 瑞士网格” (Modern Editorial × Swiss Grid)**，在 6 寸物理尺寸（`90.6 × 122.4 mm`）上优先保证 **40–60 cm 桌面观看距离**的瞬时辨识度，拒绝过度堆砌。
2. **分阶段独立交付、零本机环境阻滞**：
   - **Phase 1（Web MVP + LAN/单文件实测，仅需本机 Node.js）**：可离线运行的 4 视图桌面台历（主日历 / 日程待办 / 专注番茄 / 静谧画报），完整离线公农历/24 节气/传统黄历，独立版本化法定节假日数据，Open-Meteo 免费天气，含本地 Todo 队列数据结构与 `preview:lan` 局域网联调服务。
   - **Phase 2（Android WebView Kiosk 壳 APK + CI 稳定签名打包）**：极简 Java Android 壳（目标精简维护，不以行数牺牲生命周期与安全），实现真全屏沉浸、原生生命周期与夜间策略调度、`WebViewAssetLoader` 本地离线运行、`NeoBridge` 安全桥接（Keystore 凭据、电量、可选亮度/TTS）、以及 GitHub Actions 稳定签名构建。
   - **Phase 3（Java Spring Boot 3.x 插件化后端）**：基于 `WidgetProvider` SPI + 有界并发池的统一聚合后端，支持 Apple/Google/飞书 ICS 订阅范围查询、乐观并发 Todo 同步、AI 语录/简报、灰度抖动画框服务。
3. **务实的电子纸工程体验**：前台可见期间对齐系统整分钟刷新、最小化无变化 DOM 重绘、固定数字槽位防抖动、真实硬件能力探测与优雅降级。

### 1.2 Non-Goals
- **禁止刷机 / Root / 私有 EPD 硬件驱动**：不修改 SmartOS，不调用未公开厂商 EPD HAL，不承诺硬件级波形控制。
- **不做秒级跳动主时钟或 60Hz 动画**：主时钟精确到分钟，专注计时同样按分钟展示。
- **不绑定商业云账号**：所有核心历法离线可用，天气默认免 Key，后端完全自托管可选。

---

## 2. Visual, Physical Ergonomics & Layout Specification (B3, S3, S4)

### 2.1 Physical Readability Floor (Mandatory Constraints)
目标屏有效区域 **`90.6 × 122.4 mm`**（竖屏 `1072 × 1448` @ 300 PPI）。禁止假定 Neo 2 浏览器必然上报 `DPR = 2`：前端必须使用 `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">` 并基于 `min(100vw, 100vh)` 比例单位（及 JS 运行时视口校准）保证物理比例一致。

以基准逻辑视口 `536 × 724 CSS px`（对应 `1 CSS px ≈ 0.169 mm`）作为**首轮真机校准起点**：
- **信息优先级（空间不足时按逆序主动隐藏，严禁无限缩小字号）**：
  `1. 当前时间` > `2. 公历日期与星期` > `3. 当月月历` > `4. 核心天气与下一条日程` > `5. 装饰信息（一言/宜忌）`
- **字号下限（基准视口下）**：
  - 核心数字时钟：竖屏 `88–104 px`（物理字框高度约 `14.9–17.6 mm`，50cm 清晰可读）；横屏受 `90.6 mm` 物理高度限制，独立允许下限 `84–96 px`（横屏专属例外）。
  - 当日大号日期：`44–52 px`
  - 月历日期格：`20–24 px`（冻结周起始日为**周一**，`周一`至`周日` 7 列；最坏 6 周如 `2026-03` + 星期标题 = 7 行，单行高不低于 `36 px / ~6.1 mm`）
  - 核心正文（天气/日程标题）：`18–20 px`
  - 辅助标签（农历/节气/星期/周数）：**硬下限 `15 px`（约 `2.5 mm`）**，除极小「休/班」方印角标（`12–13 px` 粗体高对比边框）外，不得出现小于 `15 px` 的正文。
- **最小触控区**：底部导航 Tab 与主要交互按钮高度 **≥ `48 CSS px`（物理约 `8.1 mm`）**；右上角设置入口触控热区 **≥ `48 × 48 CSS px`**。

### 2.2 6-Level Grayscale Tokens & Contrast Rules (S3)
采用 **6 级墨水灰阶 Token**（明确数量，消除矛盾）：
- `--ink-paper: #FFFFFF`（纯白纸底）
- `--ink-black: #000000`（主文字、时钟、核心边框）
- `--ink-dark: #222222`（次级正文）
- `--ink-muted: #555555`（农历/非本月日期/弱标签）
- `--ink-line: #888888`（内部细网格线；提升至 `#888888` 以防 `#BFBFBF` 在部分刷新模式下发虚）
- `--ink-tint: #E5E5E5`（辅助底纹；**关键状态严禁仅靠浅灰底区分**，必须同时叠加实线边框、加粗或反白文字）

**数字防抖动策略**：时钟与计时器同时启用 `font-variant-numeric: tabular-nums` **且**采用独立固定宽度 `<span>` 槽位（`HH` `:` `MM` 每位固定宽度），即使系统回退字体不支持 `tabular-nums` 也绝不横向跳动。严格禁用 `box-shadow`、`backdrop-filter`、`linear-gradient`、`transition`、`animation`。

### 2.3 Portrait Home Calendar Layout (`1072 × 1448`, Default)
按物理高度重新分配，给月历和底部导航留足呼吸感：
1. **顶栏 (`48 px` / ~6.6%)**：左侧 `2026年12月 · W52`；右侧紧凑状态（离线标记 / 电量百分比）+ `48×48` 齿轮设置入口。
2. **时间与日期区 (`200 px` / ~27.6%)**：
   - 左列（62%）：超大等宽时钟 `HH:MM` + 星期（如 `星期三`）。
   - 右列（38%）：公历大字日期（如 `23`）+ 农历（`冬月十四`）+ 单枚黑底白字方印（优先展示当日节气/法定假日，否则展示下一节气名）。**移除冗杂的并行小字标签**。
3. **当月月历网格 (`272 px` / ~37.6%)**：
   - 严格按 **1 行星期头 + 6 行日期**（如 `2026-03` 最坏 6 周场景）预留固定等高行距，绝不因月份行数变化导致页面跳动。
   - 单元格状态叠加优先级：**今日实心黑圆反白 > 休/班高对比角标 > 底部日程实心黑点**；月历格在主屏为只读展示（点击日期区可整体跳转「日程待办」页，避免强塞过小单元格点击热区）。
4. **精简信息带 (`156 px` / ~21.5%)**：
   - 上行（核心天气条，单行横排）：黑白 SVG 线稿图标 + 当前温度（`9°`）+ 天气文字 + 高低温（`4°/12°`）+ 当日最高降水概率（`10%`）。
   - 下区（仅展示 **1–2 条**最紧迫日程/未完成待办，单行截断 `text-overflow: ellipsis`）。
   - **每日一言与黄历宜忌默认移出主屏拥挤区**（可在设置中二选一开启紧凑底栏单行显示，或完整展示于「静谧画报」与「日历详情」区）。
5. **底部导航栏 (`48 px` / ~6.6%)**：4 等分大触控 Tab：`日历` | `待办` | `专注` | `画报`（选中项使用 `3px` 实心黑底线 + 加粗文字）。

### 2.4 Landscape Layout (`1448 × 1072`, Dedicated 2-Column Spec) (S4)
横屏物理高度仅约 `90.6 mm`（基准约 `724 × 536 CSS px`），严禁直接缩放竖屏：
- **左栏（46% 宽）**：顶部日期与农历/节气印章 + 中部大号时钟（`84–96 px`）+ 底部核心天气单行条。
- **右栏（54% 宽）**：顶部简化状态/设置 + 6 行固定高度月历网格（主屏）或日程/待办列表，底部留 `48 px` 导航栏（横跨全宽）。
- **布局切换 vs 屏幕旋转分离**：Web 设置中提供「布局模式：`自动 | 竖屏布局 | 横屏布局`」仅控制 CSS 排版；设备物理方向锁定由系统或 Android 壳 `NeoBridge.setOrientationMode(mode)` 控制（普通浏览器隐藏硬件旋转锁定项）。

### 2.5 Other Three Views
- **「待办与日程」(`agenda`)**：上半区显示未来 3 天日程（按日期分组，超出滚动）；下半区触控待办清单（单行高度 ≥ `52 CSS px`，大勾选框 + 同步状态角标，支持本地快速新增预设/输入框录入及筛选已完成）。
- **「专注番茄」(`focus`)**：超大剩余分钟（如 `25 min`），基于**绝对结束时间戳 (`endAtMs`)** 计算剩余分钟，避免休眠或漂移误差；粗黑分段进度条；底部 `52 px` 高大按钮（`开始/暂停`、`25m / 45m / 5m`、`重置`）；结束时若支持 `NeoBridge.speak()` 则播报提示。
- **「静谧画报」(`gallery`)**：大留白单向历风格——上方高对比度黑白画报/预置几何线稿或后端灰度图（占 52% 高），下方大号日期 + 完整衬线排版「每日一言」与精简「今日宜忌」。

---

## 3. Exact File Plan

```text
neo2-eink-calendar/
├── .spec-workflow/
│   └── 2026-12-23-neo2-eink-calendar/
│       ├── 01-spec.md                      # 本文档（Rev 2）
│       ├── 02-spec-review.md               # GPT 6.3 Astra 审稿意见
│       ├── 03-exec-summary.md              # Flash 执行摘要
│       └── 04-code-review.md               # 最终代码审稿
├── contracts/
│   └── openapi.yaml                        # Phase 1 & Phase 3 共享的正式 REST/JSON 契约
├── web/                                    # Phase 1: 墨水屏 Web 前端（Vite + Chrome 74 兼容构建）
│   ├── package.json
│   ├── package-lock.json                   # 首次初始化生成并提交，确保 npm ci 可复现
│   ├── vite.config.js                      # 标准目录构建 (base: './', 输出 web/dist/)
│   ├── vite.singlefile.config.js           # 自包含经典脚本单文件构建 (输出 web/dist-single/ + SHA-256 CSP)
│   ├── index.html
│   ├── src/
│   │   ├── main.js                         # 应用入口、视图路由、全局状态与错误边界
│   │   ├── data/
│   │   │   ├── holidays/
│   │   │   │   ├── CN-2025.json            # 已核验国务院 2025 休假与补班数据
│   │   │   │   ├── CN-2026.json            # 已核验国务院 2026 休假与补班数据
│   │   │   │   └── index.js                # 静态内联注册表 + 运行时校验加载器
│   │   │   ├── quotes-offline.js           # 本地预置精选语录（完全断网可用）
│   │   │   └── gallery-offline.js          # 本地预置黑白 SVG 艺术插画集
│   │   ├── styles/
│   │   │   ├── tokens.css                  # 6 级灰阶 Token、300 PPI 排印变量
│   │   │   ├── layout.css                  # 竖屏主构图 + 独立横屏双栏布局
│   │   │   └── views.css                   # 四视图样式 + 设置抽屉 + 实验性重绘遮罩
│   │   ├── core/
│   │   │   ├── clock.js                    # 绝对时间分钟对齐、防重去重、visibilitychange 恢复
│   │   │   ├── lunar.js                    # 离线公农历/24节气/传统节日/黄历 (固定版本 lunar-javascript, Asia/Shanghai)
│   │   │   ├── holiday.js                  # 法定休假/补班规则引擎（官方补班 > 周末；未收录年份显式提示）
│   │   │   ├── weather.js                  # Open-Meteo 客户端 + 按 (lat,lon,tz) 缓存 + 单一数据源互斥
│   │   │   ├── storage.js                  # 启动真实读写探测 + 版本化快照 + JSON 导入导出
│   │   │   ├── todo-store.js               # 本地原子 todos + pendingMutations 状态机（UUID/version/tombstone）
│   │   │   ├── todo-sync.js                # 单服务器乐观并发同步协议（If-Match/baseVersion/冲突保留）
│   │   │   ├── api-client.js               # 统一 Bearer 鉴权客户端 + 鉴权图片 Blob 加载器
│   │   │   ├── bridge.js                   # window.NeoBridge 安全封装 + 浏览器 Mock + 能力探测
│   │   │   └── screen-redraw.js            # Web 层实验性全屏黑白重绘（默认关闭自动，互斥/超时保护）
│   │   ├── components/
│   │   │   ├── weather-icons.js            # 纯黑白极简 SVG 天气图标集
│   │   │   └── settings-modal.js           # 触控设置抽屉（含配置/待办 JSON 导入导出、手动重绘）
│   │   └── views/
│   │       ├── calendar-view.js
│   │       ├── agenda-view.js
│   │       ├── focus-view.js               # 绝对结束时间戳番茄钟
│   │       └── gallery-view.js
│   ├── tests/
│   │   ├── lunar.test.js                   # 独立核验样本：闰月、节气边界、跨年、Asia/Shanghai
│   │   ├── holiday.test.js                 # 春节跨月、国庆、补班覆盖周末、未发布年份、坏数据回退
│   │   ├── clock.test.js                   # 绝对时间对齐、Native/JS tick 去重、休眠跳变校正
│   │   ├── storage.test.js                 # 读写探测失败降级、配额异常、导入导出校验
│   │   ├── todo-store.test.js              # 离线增改删、重启恢复、pendingMutations 原子性
│   │   ├── todo-sync.test.js               # 重复提交幂等、乱序、409/412 冲突保留、远端删除、首次绑定
│   │   └── singlefile.test.js              # 产物级自检：单文件无外部资源/动态 import、核心 DOM 渲染
│   └── preview/
│       └── device-frame.html               # PC 模拟 Neo 2 竖/横屏外壳（注明仅验构图，物理字号需真机）
├── scripts/
│   ├── preview-lan.mjs                     # 零依赖 Node 局域网静态预览服务（显式打印本机 IP:Port 与停止方式）
│   ├── sync-web-to-android.mjs             # 同步 web/dist 至 android-shell/app/src/main/assets/web
│   ├── test-artifacts.mjs                  # 验证 dist 与 dist-single 产物完整性、自包含与离线启动
│   └── deploy-to-neo2.ps1                  # Windows MTP 推送脚本（含清晰手动复制兜底说明）
├── android-shell/                          # Phase 2: 极简 Java Android Kiosk 壳
│   ├── gradlew
│   ├── gradlew.bat
│   ├── gradle/wrapper/
│   │   ├── gradle-wrapper.jar
│   │   └── gradle-wrapper.properties
│   ├── build.gradle
│   ├── settings.gradle
│   ├── gradle.properties
│   └── app/
│       ├── build.gradle                    # minSdk 26, targetSdk 34, Java 17, androidx.webkit + security-crypto
│       └── src/main/
│           ├── AndroidManifest.xml         # 仅声明 INTERNET, ACCESS_NETWORK_STATE（无 WAKE_LOCK）
│           ├── res/xml/network_security_config.xml  # 默认禁止明文，支持用户导入自托管受信任 CA 证书
│           ├── assets/web/                 # 构建同步产物（由 WebViewAssetLoader 托管）
│           └── java/com/neo2calendar/shell/
│               ├── MainActivity.java       # 生命周期状态机 + WebViewAssetLoader + CSP/导航拦截 + ACTION_TIME_TICK
│               ├── NeoBridge.java          # 参数/频控校验 + UI线程切换 + Keystore 凭据读取 + 能力探测
│               ├── SecureCredentialStore.java # 基于 Android Keystore (EncryptedSharedPreferences) 的 Token 存储
│               └── LifecycleStateController.java # ACTIVE / NIGHT_DIM / NIGHT_SLEEP_ALLOWED / BACKGROUND 状态机
├── backend/                                # Phase 3: Java Spring Boot 3.x 可扩展聚合后端
│   ├── pom.xml                             # Spring Boot 3.3, Java 17, ical4j, sqlite-jdbc
│   ├── Dockerfile
│   ├── docker-compose.yml                  # 附带 Caddy 自动 HTTPS 反向代理示例
│   └── src/main/java/com/neo2calendar/server/
│       ├── CalendarServerApplication.java
│       ├── config/
│       │   ├── BearerAuthFilter.java       # 默认保护所有读/写 /api/**（放行 OPTIONS 预检；关闭仅限 dev profile）
│       │   ├── CorsConfig.java             # 精确放行 https://appassets.androidplatform.net 与配置的预览 Origin
│       │   └── WidgetExecutorConfig.java   # 有界线程池与队列上限
│       ├── spi/
│       │   └── WidgetProvider.java         # 插件接口（含独立超时预算、缓存键与 stale 标记）
│       ├── provider/
│       │   ├── WeatherWidgetProvider.java
│       │   ├── IcsCalendarProvider.java    # 支持 [from, to) 范围、全天排他结束日、重复事件实例 ID 去重
│       │   ├── QuoteWidgetProvider.java
│       │   └── GalleryWidgetProvider.java  # 鉴权图片流 + 16 灰阶 Floyd-Steinberg 抖动裁剪
│       ├── todo/
│       │   ├── TodoEntity.java             # UUID, title, done, priority, version, updatedAt, deleted(tombstone)
│       │   ├── TodoRepository.java
│       │   └── TodoController.java         # 幂等 POST + If-Match/baseVersion PATCH + 409/412 冲突体
│       └── api/
│           └── DashboardController.java    # GET /api/v1/dashboard?from=...&to=... 并发有界聚合
└── .github/
    └── workflows/
        └── build-apk.yml                   # Node 构建+验产物 → 同步 → Gradle 稳定签名 APK + 单测 + Lint
```

---

## 4. Network, Security & Trust Boundaries (B1, B2)

### 4.1 Production Communication Architecture (Single Frozen Design)
- **Android 壳静态资源托管**：使用 `androidx.webkit.WebViewAssetLoader`，映射至 `https://appassets.androidplatform.net/assets/web/`，并强制设置 `WebSettings.MIXED_CONTENT_NEVER_ALLOW`。
- **正式后端传输安全**：
  - 正式自托管后端（含家用 NAS / 云服务器）**必须通过有效 TLS 证书提供 HTTPS**（在 `backend/docker-compose.yml` 提供 Caddy + Let's Encrypt / 局域网受信任私有 CA 方案；`network_security_config.xml` 声明 `<trust-anchors>` 支持用户安装或打包的自托管根 CA，**严禁重写 `onReceivedSslError` 忽略证书错误**）。
  - **禁止在 `network_security_config.xml` 中尝试配置 CIDR 网段**（Android 不支持）；亦**严禁开启 `MIXED_CONTENT_ALWAYS_ALLOW`**。
  - 若用户在 Phase 1 纯开发联调阶段需要无证书局域网测试，使用 PC 端 `preview:lan`（同源 HTTP）进行联调，且明确禁止传输生产长期凭据与私密日程。
- **CORS 契约**：Spring Boot `CorsConfig` 精确允许 `https://appassets.androidplatform.net` 及配置的开发预览 Origin；允许方法 `GET, POST, PATCH, DELETE, OPTIONS`；允许请求头 `Authorization, Content-Type, If-Match, X-Operation-Id`；`BearerAuthFilter` 在鉴权前直接放行 `OPTIONS` 预检请求。

### 4.2 WebView Hardening & JSBridge Trust Boundary
- **导航与加载白名单**：
  - WebView **显式开启**可信本地页面运行所需的 JavaScript 与 DOM 存储：`setJavaScriptEnabled(true)`、`setDomStorageEnabled(true)`；同时关闭所有不必要的文件/内容访问：`setSupportMultipleWindows(false)`、`setAllowFileAccess(false)`、`setAllowContentAccess(false)`、`setAllowFileAccessFromFileURLs(false)`、`setAllowUniversalAccessFromFileURLs(false)`。
  - `WebViewClient.shouldOverrideUrlLoading` 仅允许 `https://appassets.androidplatform.net/*` 的顶层导航；任何其他 URL 一律拦截并交由系统浏览器 `Intent.ACTION_VIEW` 打开，**禁止远程脚本、远程 iframe 与弹窗**。
  - **按构建模式独立生成 CSP（消除单文件冲突）**：
    - 标准目录构建（`web/dist/`，用于 Android AssetLoader 与 LAN 预览）：严格外部脚本策略 `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.open-meteo.com https:; frame-src 'none'`，静态资源使用 `base: './'` 相对路径以同时兼容 `/` 与 `/assets/web/` 子路径。
    - 单文件离线构建（`web/dist-single/neo2-calendar.html`）：构建脚本自动计算最终内联经典 `<script>` 的 SHA-256 摘要并注入 `script-src 'sha256-...'`（绝不为了单文件放宽 Android 产物的 CSP）。
- **反 XSS 渲染铁律**：所有外部文本（天气、ICS 日程标题/地点、Todo 标题、每日一言、AI 输出）**100% 使用 `textContent` / DOM 节点构造**，严禁使用 `innerHTML` 拼接外部字符串。
- **唯一通信与凭据隔离路径（冻结）**：
  - 全链路统一使用 **`Authorization: Bearer <token>`**。后端 `/api/v1/**` 的**所有读写接口**默认强制鉴权；仅当显式启动 `--spring.profiles.active=dev` 且配置 `calendar.auth.disabled=true` 时允许开发免鉴权。
  - **Android 正式模式（唯一路径）**：所有私有后端请求（含 JSON API 与鉴权图片）**一律通过 `NeoBridge.proxyBackendRequest(...)` 执行**（不走浏览器跨域 `fetch`，不依赖浏览器 CORS，Token 永不暴露给 JS 或 `localStorage`）。用户确认的 `backendBaseUrl`（强制 `https://`）与 Token 绑定保存在基于 Android Keystore 的 `EncryptedSharedPreferences` 中；切换 `backendBaseUrl` 时自动清空旧 Token；原生代理仅接受受限相对路径 `/api/v1/*` 与白名单业务头（`Content-Type`, `If-Match`, `X-Operation-Id`），**禁止跨源 HTTP 重定向时携带 `Authorization` 头**。
  - **鉴权图片传输**：原生代理收到图片响应后校验 MIME（仅允许 `image/png`, `image/jpeg`, `image/webp`）与大小上限（`≤ 2 MB`），以 `bodyBase64` 回传给 Web，前端解码为 `Blob` + `URL.createObjectURL(blob)` 渲染并在切换时及时 `revokeObjectURL`。
  - **浏览器预览模式（LAN HTTP / PC）**：使用标准 `fetch()` + 精确 CORS（`OPTIONS` 预检），Token 仅存于内存/`sessionStorage`（临时测试凭据，UI 明示关闭失效）；`preview:lan` 明确定位为静态预览与受控跨域联调服务（不承诺隐藏式反向代理）。

### 4.3 JSBridge Contract (`window.NeoBridge`) & Native Callbacks
所有涉及窗口/UI 的 Bridge 方法必须在 Java 侧校验参数范围、限制调用频率（如 TTS 最小间隔 3s、亮度校验 `[0.0, 1.0]` 或 `-1`）并通过 `runOnUiThread(...)` 执行；夜间策略与运行态最终决策权归原生层：

```ts
interface NeoBridge {
  /** 返回 JSON: { level: number, charging: boolean } */
  getBatteryInfo(): string;

  /** 返回设备与 WebView 探测 JSON:
   *  { isNativeShell: boolean, appVersion: string, androidSdk: number,
   *    webViewPackage: string, webViewVersion: string,
   *    capabilities: { brightness: boolean, tts: boolean, orientationLock: boolean, frontlight: false } }
   */
  getCapabilities(): string;

  /** 返回当前原生运行态 JSON: { state: "ACTIVE"|"NIGHT_DIM"|"NIGHT_SLEEP_ALLOWED"|"BACKGROUND", updatedAtMs: number } */
  getRuntimeState(): string;

  /** 请求设置窗口亮度 (0.0~1.0 或 -1 恢复默认)；在 NIGHT_DIM 状态下由原生策略钳制上限 */
  setScreenBrightness(brightness: number): boolean;

  /** 设置设备屏幕方向锁定: "auto" | "portrait" | "landscape" */
  setOrientationMode(mode: string): boolean;

  /** 持久化并生效原生夜间策略: JSON { mode: "off"|"dim"|"release", start: "HH:mm", end: "HH:mm", dimLevel: number } */
  setNightPolicy(policyJson: string): boolean;
  getNightPolicy(): string;

  /** 绑定并持久化 HTTPS 后端地址及凭据到 Android Keystore（切换 origin 自动清除旧 Token；不返回明文 Token） */
  configureBackend(httpsBaseUrl: string, tokenOrEmpty: string): boolean;
  getBackendStatus(): string; // JSON: { baseUrl: string, hasToken: boolean }
  clearBackendCredentials(): boolean;

  /** 原生唯一私有后端代理（异步通过 window.__neoOnProxyResponse 回传）
   *  path 必须以 "/api/v1/" 开头；responseType: "json" | "binary" (<=2MB) */
  proxyBackendRequest(requestId: string, method: string, path: string, bodyJson: string, headersJson: string, responseType: string): void;

  /** 可选短文本 TTS 播报（长度 <= 80 字，3s 频控，无引擎时返回 false） */
  speak(text: string): boolean;
}
```

**Native → Web 异步回调契约（主线程安全，WebView 销毁后自动丢弃）**：
- `window.__neoOnTimeTick(epochMs: number)`：前台 `ACTIVE` / `NIGHT_DIM` 下收到 `ACTION_TIME_TICK` 时调用。
- `window.__neoOnRuntimeStateChange(stateJson: string)`：原生状态在 `ACTIVE | NIGHT_DIM | NIGHT_SLEEP_ALLOWED | BACKGROUND` 之间任意切换、或 `onResume` / 系统时间与时区变更重算后立即推送。
- `window.__neoOnProxyResponse(resJson: string)`：回传 `{ requestId, ok, status, contentType, bodyText?, bodyBase64?, errorCode?, errorMessage? }`，前端 `api-client.js` 按 `requestId` 匹配 Promise 并支持超时清理（默认 10s）。

---

## 5. Data Models & Consistency Contracts (B4, B5, S1, S2, S6)

### 5.1 Lunar vs Statutory Holiday Separation (B4)
- **`core/lunar.js`**：固定依赖版本（如 `lunar-javascript@1.6.x`），职责严格限定为：**公历 ↔ 农历换算、干支、24 节气、传统民俗节日、黄历宜忌**。声明已验证年份范围 `2000–2050`，所有日期边界统一按 **`Asia/Shanghai` (UTC+8)** 计算（若设备时区非 `Asia/Shanghai`，在顶栏/设置中显式标注“中国历法按东八区计算”）。
- **`core/holiday.js` + `src/data/holidays/CN-YYYY.json`**：独立存储国务院年度放假调休安排：
  ```json
  {
    "year": 2026,
    "schemaVersion": 1,
    "dataVersion": "2026.1",
    "publishedAt": "2025-11-04",
    "source": "国务院办公厅关于2026年部分节假日安排的通知",
    "holidays": [
      { "date": "2026-01-01", "name": "元旦", "type": "rest" }
    ],
    "workdays": [
      { "date": "2026-01-04", "name": "元旦补班", "type": "work" }
    ]
  }
  ```
- **判定与降级规则**：
  1. 优先级：**官方补班日 (`workdays`) > 官方休假日 (`holidays`) > 普通周末规则**；官方调休角标（「休」「班」）与传统节日名（如「中秋」「冬至」）独立字段表达。
  2. **未公布/未收录年份**：显式标记 `status: "unpublished"`，界面显示「YYYY年调休未收录」，**绝不把普通周末推算为官方假日**，并自动隐藏「距下一个法定假日」倒计时。
  3. **更新与回退**：支持通过重新构建、设置抽屉 JSON 手动导入或 Phase 3 后端拉取新年度文件；导入时严格校验 schema/年份/版本号，校验失败保留上一个有效版本并报错。

### 5.2 Todo Optimistic Concurrency & Offline Sync Protocol (B5 — Frozen)
Phase 1 即按最终持久化数据结构落盘，支持完整的三方冲突检测与跨重启恢复：
- **实体模型**：
  ```json
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "确认 Neo 2 桌面支架尺寸",
    "done": false,
    "priority": 1,
    "version": 3,
    "updatedAt": "2026-12-23T09:30:00+08:00",
    "deleted": false
  }
  ```
- **本地原子存储 (`todo-store.js`)**：使用单份版本化 JSON 快照原子写入（上限 200 条），同时持久化**不可变基准值 (`baseValues`)** 与**冲突候选态 (`conflicts`)**，确保重启不丢失三方合并上下文：
  ```json
  {
    "schemaVersion": 1,
    "backendNamespace": "local",
    "confirmedTodos": {},
    "pendingMutations": [
      {
        "operationId": "op-uuid-1",
        "todoId": "550e8400-...",
        "type": "patch",
        "payload": { "done": true },
        "baseVersion": 3,
        "baseValues": { "done": false },
        "createdAt": "2026-12-23T10:01:00+08:00"
      }
    ],
    "conflicts": {
      "550e8400-...": {
        "todoId": "550e8400-...",
        "reason": "field_conflict",
        "localCandidate": { "title": "本地标题", "done": true },
        "serverSnapshot": { "title": "手机标题", "done": false, "version": 5, "deleted": false },
        "detectedAt": "2026-12-23T10:05:00+08:00"
      }
    }
  }
  ```
- **串行队列、合并、幂等与防回退规则 (`todo-sync.js`)**：
  1. **离线操作合并与串行提交**：同一 `todoId` 严格按 FIFO 串行提交（单条在途，绝不并发发出同 ID 的多个请求）。未发送的本地连续操作按确定规则合并：`create + patch` 合并为更新后的 `create`；`create + delete` 直接本地抵消移除；连续 `patch` 合并 `payload` 且**保留首次修改前的原始 `baseValues`**。前一条请求被服务端确认返回新 `version` 后，立即将同 `todoId` 后续排队操作的 `baseVersion` 重基准为新版本号。
  2. **全方法幂等 (`POST / PATCH / DELETE`)**：所有写请求均携带 `X-Operation-Id`（服务端按 `operationId` 幂等表保存最近操作结果并返回最新实体）。`PATCH /api/v1/todos/{id}` 发送显式目标字段（禁止 `toggle`）+ `If-Match: "<baseVersion>"`；`DELETE /api/v1/todos/{id}` 同样校验 `If-Match: "<baseVersion>"` 并返回墓碑实体 `{ id, version, deleted: true, updatedAt }`。网络应答丢失后重试相同 `X-Operation-Id` 命中服务端幂等记录，直接返回首次成功的新实体而不会误报 `412`。
  3. **单调版本防回退**：拉取 `/api/v1/dashboard` 合并 `confirmedTodos` 时，对每条记录仅当 `incoming.version >= existing.version` 时才更新（严禁过期/乱序 dashboard 快照将已确认的新版本回退为旧版本），随后在内存中按序重放 `pendingMutations` 合成视图。
  4. **三方冲突判定与持久化恢复 (`409 / 412`)**：服务端返回 `{ serverTodo, reason }`。利用不可变 `baseValues` 与 `serverTodo` 逐字段对比：若对每个本地修改字段 `k` 均满足 `serverTodo[k] === mutation.baseValues[k]`（且 `serverTodo.deleted === false`），说明远端仅改了其他不重叠字段，自动以 `serverTodo.version` 重基准并保留本地字段重发；若任一修改字段 `serverTodo[k] !== mutation.baseValues[k]` 或 `serverTodo.deleted === true`，写入持久化 `conflicts[todoId]` 并在待办页提供「保留本机（若远端已删则重建或覆盖新版本）/ 采用云端」操作，**绝不静默丢弃**。
  5. **重试、鉴权与首次绑定**：网络异常保留队列指数退避（30s → 2m → 10m）；`401/403` 暂停同步并提示检查凭据；首次从 `local` 绑定后端时弹窗选择「合并导入本地待办」或「仅使用后端（先导出本地备份）」；切换后端按 `originHash` 隔离命名空间。

### 5.3 Dashboard Range Query, Weather Deduplication & Provider Isolation (S1, S2, S6)
- **范围查询契约 (`GET /api/v1/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&lat=...&lon=...&tz=Asia/Shanghai`)**：
  - 定义「未来 3 天」为**包含今日共 3 天** `[today, today + 3d)`；前端请求区间为**当月整月与 Agenda 3 天区间的并集**（月末自动向后延伸覆盖下月初），单次请求满足月历小黑点与日程列表。
  - 事件模型明确 `allDay: boolean`、`start`、`end`（全天事件采用 RFC 5545 排他结束日）、跨午夜事件按区间相交 (`eventStart < rangeEnd && eventEnd > rangeStart`) 匹配并拆天显示、重复事件按 `uid + "_" + recurrenceStart` 去重（ICS 取消/删除事件同步剔除）。
- **天气单一数据源与防乱序 (S2)**：
  - 默认城市：**武汉**（`city: "武汉"`, `lat: 30.5928`, `lon: 114.3055`, `tz: "Asia/Shanghai"`），设置抽屉提供国内常用城市快速选择（武汉、北京、上海、广州、深圳、杭州、成都、南京、西安、重庆等）及自定义城市名与经纬度输入。
  - 缓存键严格包含 `lat.toFixed(2) + "," + lon.toFixed(2) + "," + tz`（切换城市立即失效旧缓存，并递增 `requestSeq` 丢弃旧城市的迟到响应）。
  - 配置有效后端时仅由后端聚合提供天气，禁用前端直连 Open-Meteo 定时器；无后端时启用前端 Open-Meteo（60 分钟周期、8s 超时、失败退避、超过 3 小时标注「缓存过期」、首次无缓存失败显示简洁占位 `--° / 暂无天气`）。`precipProb` 明确为**当日最高降水概率 (%)**。
- **后端插件有界隔离 (S6)**：
  - `DashboardController` 使用固定有界线程池（`core=4, max=8, queue=16`，队列满直接降级不排队阻塞），并发调用 `WidgetProvider`；单插件 HTTP 连接 2s / 读取 3s / 总预算 3.5s，超时主动 `cancel(true)` 中断并释放底层 HTTP 连接；dashboard 总预算 4.5s；缓存键包含 `(providerId, queryRange, userNamespace)`，降级返回旧缓存并标 `stale: true`。

---

## 6. Three Execution Modes & Runtime Compatibility (B6, S5)

### 6.1 Capability Matrix
| 能力项 | 模式 1：单文件 HTML (`dist-single`) | 模式 2：Node LAN HTTP 预览 (`preview:lan`) | 模式 3：Android AssetLoader APK |
| :--- | :--- | :--- | :--- |
| 本地公农历、时钟、4 视图 | **必须支持** | **必须支持** | **必须支持** |
| 无电脑/无服务器冷启动 | 取决于阅读器浏览器是否允许打开本地 HTML（真机验证） | 不保证（依赖电脑在线） | **必须支持（内嵌 assets）** |
| 稳定持久化 (`localStorage`) | 启动实测探测，不可用时显式警告 | 同一固定 IP:Port Origin 下可用 | **必须支持** |
| 天气与后端通信 | 尽力而为（受本地 Origin CORS 限制） | 联调主路径 | **正式 HTTPS + Keystore 鉴权** |
| Bridge / 防休眠 / 夜间策略 | 不支持 | 不支持 | **支持（按硬件能力探测降级）** |

### 6.2 Concrete Engineering Requirements
- **单文件产物 (`vite.singlefile.config.js`)**：输出完全自包含的经典 `<script>`（非 `type="module"`，规避旧 WebView 本地 ESM CORS 报错），所有 CSS、JS、SVG、离线假日 JSON、语录与插画全部内联，零动态 `import()`、零外部字体链接、零启动期 JSON `fetch`。
- **存储探测与迁移 (`storage.js`)**：启动时执行真实 `setItem/getItem/removeItem` 探测，捕获 `SecurityError` 与 `QuotaExceededError`；若不可持久化，在顶部/待办页显示明显非侵入提示「当前模式无法永久保存待办」，绝不误导用户；设置抽屉内置**一键导出/导入 JSON**（配置 + 待办），解决 3 种模式 Origin 隔离的数据迁移。
- **可执行的 LAN 预览脚本 (`scripts/preview-lan.mjs`)**：通过 `npm --prefix web run preview:lan` 启动，监听 `0.0.0.0:4173`（可配 `PORT`），打印局域网本机所有 IPv4 访问地址（如 `http://192.168.x.x:4173/`）与 `Ctrl+C` 停止提示，并暴露 `/health` 方便连通性验证。
- **MTP 推送与兜底 (`scripts/deploy-to-neo2.ps1`)**：基于 Windows Shell COM (`Shell.Application`) 定位 `Neo 2\内部共享存储空间\Download`（不假定存在磁盘盘符）；若 COM 推送失败，输出清晰的资源管理器手动拷贝路径指引。
- **双构建与产物验证 (`scripts/test-artifacts.mjs`)**：`npm --prefix web run build` 依次产出标准目录 `web/dist/` 与单文件 `web/dist-single/neo2-calendar.html`；`preview:lan` 服务根目录固定为 `web/dist/`。`test:artifacts` 基于 Node + `jsdom`（或本机可用 Chromium）实际加载运行两份产物，验证：① CSP 策略与单文件内联脚本 SHA-256 哈希精确匹配；② 无残留外部启动依赖与非法 ESM；③ 离线状态下四视图均可正常渲染且无未捕获异常。
- **旧 WebView 实机核验 (S5)**：Phase 1 浏览器诊断区展示 `navigator.userAgent`、引擎版本与特性探测（`Intl`, `CSS.supports('display: grid')`, `localStorage`），并追加“关闭浏览器重开后待办仍保留”的跨重启持久化实测；Phase 2 原生壳再通过 `WebViewCompat.getCurrentWebViewPackage()` 记录精确的 WebView 包名与版本。

---

## 7. Android Lifecycle State Machine & Experimental Redraw (B7, B8, S7, S8)

### 7.1 Android Native Lifecycle State Machine (`LifecycleStateController.java`)
明确放弃对系统深度睡眠下后台精确唤醒的超纲承诺——目标为 **「前台可见期间对齐系统整分钟，休眠恢复后立即校正」**。移除未使用的 `WAKE_LOCK` 权限，不持有持续 CPU WakeLock。

| 原生状态 | 触发条件 | `FLAG_KEEP_SCREEN_ON` | 窗口亮度 | `ACTION_TIME_TICK` | 网络/番茄行为 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`ACTIVE`** | Activity 前台可见且非夜间时段（或夜间策略为 `off`） | 开启 | 恢复用户/系统默认 | 已注册，整分钟推送至 Web | 正常按周期拉取天气/后端；番茄钟按绝对时间展示与提醒 |
| **`NIGHT_DIM`** | 前台可见且处于夜间时段，策略为 `dim` | 开启 | 钳制至低亮度（若硬件支持） | 已注册 | 暂停非必要后台拉取与实验性重绘 |
| **`NIGHT_SLEEP_ALLOWED`** | 处于夜间时段，策略为 `release` | **释放**（允许 SmartOS 按系统规则休眠；不承诺次日自动亮屏，需电源键或系统唤醒） | 恢复默认 | 随暂停注销 | 暂停一切轮询；下次 `onResume` 立即校正时间与数据 |
| **`BACKGROUND`** | `onPause` / `onStop` | 释放 | 恢复默认 | **注销 Receiver** | 停止 Web 定时轮询；`onResume` 时重算当前时间、夜间状态并触发校正 |

- **状态优先级与跨层同步规则**：
  - 优先级严格固定为 **`BACKGROUND` > `NIGHT_SLEEP_ALLOWED` / `NIGHT_DIM` > `ACTIVE`**。
  - 原生层在初始化、前后台切换、夜间边界跨越、系统时间/时区变化及恢复时统一重算状态，通过 `window.__neoOnRuntimeStateChange(stateJson)` 推送给 Web（Web 启动时亦主动调用 `NeoBridge.getRuntimeState()` 对齐）；若设备在 `release` 夜间时段内实际保持前台未休眠，原生层在次日结束边界通过前台时间/Tick 重算自动切回 `ACTIVE` 并重新启用常亮。
  - **无 Bridge 的浏览器模式降级**：由 `document.visibilityState === 'visible'` 映射为 `ACTIVE` / `BACKGROUND`，不执行夜间硬件亮度控制。
- **时钟与番茄钟去重与单次提醒**：`clock.js` 使用绝对时间 `60000 - (Date.now() % 60000)` 计算下一次保底 `setTimeout`，收到 Native Tick 或 `visibilitychange` 先清理旧 timer 再重排，同一分钟不重复写 DOM。番茄钟记录绝对 `endAtMs` 与 `notifiedForEndAtMs`：`ACTIVE` 状态下到期立即提醒一次并标记已提醒；`NIGHT_DIM` / `NIGHT_SLEEP_ALLOWED` 仅静默更新完成状态不播报语音；`BACKGROUND` 恢复到 `ACTIVE` 时若刚刚到期（15 分钟内）补发一次视觉完成提示，绝不重复触发。
- **夜间策略持久化**：配置由原生 `SharedPreferences` 持久化并由 `LifecycleStateController` 掌握最终生效权。

### 7.2 Experimental Screen Redraw (B8 — Cancellable & Scoped)
- 明确命名与边界：将清残影功能定义为 **Web 层「实验性全屏黑白重绘 (`screen-redraw.js`)」**，坦诚标注“非硬件级全刷，用于辅助减轻轻微残影”。
- **手动 vs 自动触发规则 & 强制取消**：
  - **默认关闭自动周期重绘**；**手动「清残影」按钮**在 `ACTIVE` 前台任意时刻均可点击触发（不受“用户无操作”限制）；**自动周期重绘**仅在 `ACTIVE`、非夜间且距离上次触控操作 ≥ 15 秒时执行。
  - 重绘控制器维护 `activeJob` 与取消令牌：一旦收到 `NIGHT_*` / `BACKGROUND` 状态变更、`visibilitychange` 隐藏或组件卸载，立即取消未完成定时器与帧回调并同步移除遮罩。正常 JS 调度期间设置 1500ms 恢复预算超时兜底（明确这是正常主线程调度下的保护，不作为 WebView 冻结时的硬实时承诺）。
  - 使用分帧提交 + 可配置驻留时长（默认黑帧 250ms → 白帧 250ms）。

### 7.3 Build Continuity & Signing (S7)
- `android-shell/` 纳入完整 Gradle Wrapper（`gradlew`, `gradlew.bat`, `gradle-wrapper.properties`, `gradle-wrapper.jar`）。
- GitHub Actions (`build-apk.yml`) 通过仓库 Secret（Base64 编码的固定调试/个人发布 Keystore + 密码）进行**确定性一致签名**（未配置 Secret 时仅回退提示无法覆盖安装），保证用户每次下载新 APK 可直接覆盖安装，**不会因签名变化被迫卸载导致本地待办丢失**。

---

## 8. Ordered Phased Roadmap & Verification Gates

### Phase 1: Web MVP + LAN 预览 + 单文件验证（P0，立即可用）
1. 搭建 `web/` 工程与双构建配置（标准目录 + 自包含单文件）、`scripts/preview-lan.mjs`、`scripts/test-artifacts.mjs`、`contracts/openapi.yaml`。
2. 实现核心模块：`lunar.js`、`holiday.js`（内嵌 2025/2026 已核验数据）、`clock.js`、`weather.js`、`storage.js`、`todo-store.js`、`todo-sync.js`（Phase 1 冻结协议与本地队列，Phase 3 接通后端）、`bridge.js`、`screen-redraw.js`。
3. 按 6 寸物理可读性硬约束实现 4 大视图（竖屏主构图 + 独立横屏双栏）与设置抽屉。
4. 编写全部单元测试与产物验证脚本并全绿通过。
5. **真机人工验收 Gate（Phase 1 必过）**：
   - 在 Neo 2 真机 `40–60 cm` 桌面距离（关前光 / 低前光）下验收：时钟、日期、月历（切至 6 周月份 `2026-03`）、天气、超长中文日程、未收录年份（如 `2028`）与断网占位可读性；
   - 记录 Neo 2 实际 WebView 版本、`window.devicePixelRatio`、单文件打开与 LAN HTTP 预览结果。

### Phase 2: Android Java WebView Kiosk 壳 + CI 稳定签名（P1）
1. 搭建含 Gradle Wrapper 的 `android-shell/` 工程，实现 `MainActivity`, `LifecycleStateController`, `NeoBridge`, `SecureCredentialStore`, `network_security_config.xml`。
2. 实现 `scripts/sync-web-to-android.mjs` 与 `.github/workflows/build-apk.yml`。
3. **真机人工验收 & 功耗实测 Gate（Phase 2 必过，S8）**：
   - 验收真全屏、HTTPS 天气/后端、HTTP 后端拒绝、OPTIONS 预检、断网恢复、后台返回、跨午夜切换、亮度/TTS 能力探测。
   - **真实功耗对比测试**：记录 8 小时白天 + 整夜在 `常亮`、`夜间降暗`、`夜间允许休眠` 三种策略下的真实耗电百分比与网络请求次数，以实测数据决定推荐默认配置，不提前虚标续航天数。

### Phase 3: Java Spring Boot 3.x 插件化扩展后端（P2）
1. 搭建 `backend/` Maven 工程，实现 `BearerAuthFilter`、`CorsConfig`、`WidgetExecutorConfig` 与 `WidgetProvider` SPI。
2. 实现 `DashboardController`（范围查询 + 并发有界隔离）、`IcsCalendarProvider`、`TodoController`（乐观并发 + 墓碑 + 手机端快捷录入页）、`WeatherWidgetProvider`、`QuoteWidgetProvider`、`GalleryWidgetProvider`。
3. 提供 `Dockerfile` + `docker-compose.yml`（含 Caddy HTTPS 反向代理模板）与完整集成测试。

---

## 9. Verification Commands (Executable from Repo Root)

```bash
# Phase 1 (Node.js — runnable immediately on current Windows PC)
npm --prefix web ci
npm --prefix web test
npm --prefix web run build
npm --prefix web run test:artifacts
npm --prefix web run preview:lan

# Phase 2 (Linux/CI via GitHub Actions; Windows local uses gradlew.bat)
node scripts/sync-web-to-android.mjs
cd android-shell && ./gradlew assembleDebug testDebugUnitTest lintDebug && cd ..
# Windows PowerShell local equivalent:
# Push-Location android-shell; .\gradlew.bat assembleDebug testDebugUnitTest lintDebug; Pop-Location

# Phase 3 (CI or local JDK 17 + Maven)
mvn -f backend/pom.xml test
```
