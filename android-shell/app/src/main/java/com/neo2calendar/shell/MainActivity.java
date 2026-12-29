package com.neo2calendar.shell;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

/**
 * Minimalist hardened WebView Kiosk Shell for iReader Neo 2 (Spec 4 & 7).
 * - Hosts bundled offline assets via WebViewAssetLoader at https://appassets.androidplatform.net/assets/web/.
 * - Intercepts same-origin /api/preview/* via NativeFeedProxy for zero-CORS AI News & Bing/Wikimedia Gallery.
 * - Manages FLAG_KEEP_SCREEN_ON, night dim/sleep policy, orientation lock, and foreground ACTION_TIME_TICK.
 */
public class MainActivity extends AppCompatActivity implements NeoBridge.HostCallback {

    private static final String ASSET_DOMAIN = "appassets.androidplatform.net";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/web/index.html";
    private static final long DOUBLE_BACK_EXIT_MS = 2000L;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private LifecycleStateController lifecycleController;
    private SecureCredentialStore credentialStore;
    private BackendProxyClient backendProxyClient;
    private NativeFeedProxy nativeFeedProxy;
    private NeoBridge neoBridge;

    private boolean timeReceiverRegistered = false;
    private volatile boolean isActivityDestroyed = false;
    private long lastBackPressElapsedMs = 0L;

    private Boolean lastAppliedKeepOn = null;
    private Float lastAppliedBrightness = null;
    private volatile boolean keepScreenOnApplied = false;
    private boolean needsFocusKeepOnReassert = false;
    private int lastLoggedBatteryLevel = -1;
    private static boolean sWebViewTimersPaused = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable focusKeepOnReassertRunnable = this::reassertKeepScreenOnIfNeeded;

    private final BroadcastReceiver timeTickReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (isActivityDestroyed || intent == null) return;
            String action = intent.getAction();
            if (Intent.ACTION_BATTERY_CHANGED.equals(action)) {
                updateBatteryStateFromIntent(intent, "battery");
                return;
            }
            boolean stateChanged = lifecycleController.recalculateNow();
            applyWindowPolicy();
            if (stateChanged) {
                lifecycleController.recordLifecycleEvent(
                        "STATE " + lifecycleController.getCurrentState().name());
                onDispatchRuntimeState(lifecycleController.getRuntimeStateJson());
            }
            if (lifecycleController.getCurrentState()
                    == LifecycleStateController.RuntimeState.ACTIVE) {
                dispatchTimeTick(System.currentTimeMillis());
            }
        }
    };

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        lifecycleController = new LifecycleStateController(this);
        credentialStore = new SecureCredentialStore(this);
        backendProxyClient = new BackendProxyClient(credentialStore);
        nativeFeedProxy = new NativeFeedProxy();
        neoBridge = new NeoBridge(this, lifecycleController, credentialStore, backendProxyClient, this);

        // Apply persisted hardware orientation lock before layout
        applyOrientationInternal(neoBridge.getSavedOrientationMode());
        enterImmersiveMode();

        // /assets/ prefix strips "/assets/" -> opens "web/..." inside src/main/assets/web/
        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(ASSET_DOMAIN)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = findViewById(R.id.calendar_webview);
        configureHardenedWebView(webView);
        if (webView != null && sWebViewTimersPaused) {
            webView.resumeTimers();
            sWebViewTimersPaused = false;
        }
        lifecycleController.recordLifecycleEvent("onCreate");

        // Guard against accidental single-tap back exit in desk calendar mode
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                long now = SystemClock.elapsedRealtime();
                if (now - lastBackPressElapsedMs <= DOUBLE_BACK_EXIT_MS) {
                    finish();
                } else {
                    lastBackPressElapsedMs = now;
                    Toast.makeText(MainActivity.this, "再按一次返回键退出台历", Toast.LENGTH_SHORT).show();
                }
            }
        });

        webView.loadUrl(START_URL);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private void configureHardenedWebView(WebView wv) {
        wv.setBackgroundColor(Color.WHITE);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);

        WebSettings settings = wv.getSettings();
        // Required for local trusted calendar app hosted via WebViewAssetLoader (Spec 4.2)
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        wv.addJavascriptInterface(neoBridge, "NeoBridge");

        wv.setWebChromeClient(new WebChromeClient());
        wv.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url != null
                        && "https".equalsIgnoreCase(url.getScheme())
                        && ASSET_DOMAIN.equalsIgnoreCase(url.getHost())) {
                    String path = url.getPath();
                    if (path != null && path.startsWith("/api/preview/")) {
                        return nativeFeedProxy.handle(url);
                    }
                    return assetLoader.shouldInterceptRequest(url);
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url == null) return true;
                String scheme = url.getScheme();
                String host = url.getHost();
                if ("https".equalsIgnoreCase(scheme) && ASSET_DOMAIN.equalsIgnoreCase(host)) {
                    return false;
                }
                if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                    try {
                        Intent external = new Intent(Intent.ACTION_VIEW, url);
                        external.addCategory(Intent.CATEGORY_BROWSABLE);
                        startActivity(external);
                    } catch (ActivityNotFoundException ignored) {
                        Toast.makeText(MainActivity.this, "未找到可用浏览器打开链接", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                onDispatchRuntimeState(lifecycleController.getRuntimeStateJson());
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();
        Intent stickyBattery = null;
        try {
            stickyBattery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        } catch (Exception ignored) {
            // fail-safe: keep previous battery state
        }
        updateBatteryStateFromIntent(stickyBattery, "resume");
        if (webView != null) {
            if (sWebViewTimersPaused) {
                webView.resumeTimers();
                sWebViewTimersPaused = false;
            }
            webView.onResume();
        }
        lifecycleController.setForeground(true);
        needsFocusKeepOnReassert = true;
        applyWindowPolicy();
        mainHandler.removeCallbacks(focusKeepOnReassertRunnable);
        if (lifecycleController.shouldKeepScreenOn()) {
            mainHandler.postDelayed(focusKeepOnReassertRunnable, 350L);
        }
        registerForegroundTimeReceiver();
        lifecycleController.recordLifecycleEvent(
                "onResume state=" + lifecycleController.getCurrentState().name()
                        + " bat=" + lastLoggedBatteryLevel + "%");
        onDispatchRuntimeState(lifecycleController.getRuntimeStateJson());
        if (lifecycleController.getCurrentState()
                == LifecycleStateController.RuntimeState.ACTIVE) {
            dispatchTimeTick(System.currentTimeMillis());
        }
    }

    @Override
    protected void onPause() {
        mainHandler.removeCallbacks(focusKeepOnReassertRunnable);
        needsFocusKeepOnReassert = true;
        lifecycleController.recordLifecycleEvent("onPause bat=" + lastLoggedBatteryLevel + "%");
        unregisterForegroundTimeReceiver();
        lifecycleController.setForeground(false);
        applyWindowPolicy();
        onDispatchRuntimeState(lifecycleController.getRuntimeStateJson());
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
            sWebViewTimersPaused = true;
        }
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enterImmersiveMode();
            if (needsFocusKeepOnReassert && lifecycleController != null) {
                mainHandler.removeCallbacks(focusKeepOnReassertRunnable);
                if (lifecycleController.shouldKeepScreenOn()) {
                    mainHandler.postDelayed(focusKeepOnReassertRunnable, 200L);
                } else {
                    needsFocusKeepOnReassert = false;
                }
            }
        } else {
            needsFocusKeepOnReassert = true;
        }
    }

    @Override
    protected void onDestroy() {
        isActivityDestroyed = true;
        mainHandler.removeCallbacks(focusKeepOnReassertRunnable);
        unregisterForegroundTimeReceiver();
        if (neoBridge != null) {
            neoBridge.shutdown();
        }
        if (backendProxyClient != null) {
            backendProxyClient.shutdown();
        }
        if (nativeFeedProxy != null) {
            nativeFeedProxy.shutdown();
        }
        if (webView != null) {
            if (sWebViewTimersPaused) {
                webView.resumeTimers();
                sWebViewTimersPaused = false;
            }
            webView.removeJavascriptInterface("NeoBridge");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void registerForegroundTimeReceiver() {
        if (timeReceiverRegistered) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_TIME_TICK);
        filter.addAction(Intent.ACTION_TIME_CHANGED);
        filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        filter.addAction(Intent.ACTION_BATTERY_CHANGED);
        ContextCompat.registerReceiver(this, timeTickReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        timeReceiverRegistered = true;
    }

    private void unregisterForegroundTimeReceiver() {
        if (!timeReceiverRegistered) return;
        try {
            unregisterReceiver(timeTickReceiver);
        } catch (IllegalArgumentException ignored) {
            // already unregistered
        }
        timeReceiverRegistered = false;
    }

    private void enterImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void applyWindowPolicy() {
        if (isActivityDestroyed) return;
        boolean keepOn = lifecycleController.shouldKeepScreenOn();
        float brightness = lifecycleController.getEffectiveWindowBrightness();
        Window win = getWindow();
        View decor = win != null ? win.getDecorView() : null;
        boolean actualWinFlag = win != null
                && (win.getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0;
        boolean actualViewSynced = (webView == null || webView.getKeepScreenOn() == keepOn)
                && (decor == null || decor.getKeepScreenOn() == keepOn);

        if (lastAppliedKeepOn == null
                || lastAppliedKeepOn.booleanValue() != keepOn
                || actualWinFlag != keepOn
                || !actualViewSynced) {
            if (!keepOn) {
                mainHandler.removeCallbacks(focusKeepOnReassertRunnable);
            }
            if (win != null) {
                if (keepOn) {
                    win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
            if (decor != null) {
                decor.setKeepScreenOn(keepOn);
            }
            if (webView != null) {
                webView.setKeepScreenOn(keepOn);
            }
            boolean stateChanged = lastAppliedKeepOn == null || lastAppliedKeepOn.booleanValue() != keepOn;
            lastAppliedKeepOn = keepOn;
            keepScreenOnApplied = keepOn;
            if (stateChanged) {
                lifecycleController.recordLifecycleEvent(
                        "KEEP_ON " + keepOn + " state=" + lifecycleController.getCurrentState().name());
            }
        }
        if (lastAppliedBrightness == null || Math.abs(lastAppliedBrightness - brightness) > 0.001f) {
            if (win != null) {
                WindowManager.LayoutParams lp = win.getAttributes();
                lp.screenBrightness = brightness;
                win.setAttributes(lp);
            }
            lastAppliedBrightness = brightness;
        }
    }

    /**
     * Re-asserts FLAG_KEEP_SCREEN_ON and View.setKeepScreenOn after waking from sleep or
     * regaining window focus so Android 10 / iReader OS WindowManagerService unconditionally
     * refreshes its screen-on hold once any standby/keyguard transition settles.
     */
    private void reassertKeepScreenOnIfNeeded() {
        if (isActivityDestroyed || lifecycleController == null) return;
        if (hasWindowFocus()) {
            needsFocusKeepOnReassert = false;
        }
        lifecycleController.recalculateNow();
        if (!lifecycleController.shouldKeepScreenOn()) {
            applyWindowPolicy();
            return;
        }
        Window win = getWindow();
        View decor = win != null ? win.getDecorView() : null;
        if (decor != null) decor.setKeepScreenOn(false);
        if (webView != null) webView.setKeepScreenOn(false);
        if (win != null) {
            win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            win.setAttributes(win.getAttributes());
        }
        if (decor != null) decor.setKeepScreenOn(true);
        if (webView != null) webView.setKeepScreenOn(true);
        lastAppliedKeepOn = true;
        keepScreenOnApplied = true;
        boolean winFlag = win != null
                && (win.getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0;
        boolean viewKeep = webView != null && webView.getKeepScreenOn();
        lifecycleController.recordLifecycleEvent(
                "KEEP_ON_SYNC win=" + winFlag + " view=" + viewKeep + " focus=" + hasWindowFocus());
    }

    static boolean isBatteryIntentCharging(Intent status) {
        if (status == null) {
            return false;
        }
        int chargeState = status.getIntExtra(
                BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_UNKNOWN);
        return chargeState == BatteryManager.BATTERY_STATUS_CHARGING
                || chargeState == BatteryManager.BATTERY_STATUS_FULL;
    }

    static int extractBatteryLevelPct(Intent status) {
        if (status == null) {
            return -1;
        }
        int level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        if (level < 0 || scale <= 0) {
            return -1;
        }
        return Math.round((level * 100f) / scale);
    }

    private void updateBatteryStateFromIntent(Intent status, String reason) {
        boolean charging = isBatteryIntentCharging(status);
        int levelPct = extractBatteryLevelPct(status);
        boolean chargingChanged = lifecycleController.setCharging(charging);
        if (chargingChanged) {
            applyWindowPolicy();
            lifecycleController.recordLifecycleEvent(
                    "POWER chg=" + charging + " bat=" + levelPct + "%");
        }
        if (levelPct >= 0
                && (lastLoggedBatteryLevel < 0
                || Math.abs(levelPct - lastLoggedBatteryLevel) >= 1)) {
            lastLoggedBatteryLevel = levelPct;
            lifecycleController.recordLifecycleEvent(
                    "BAT " + levelPct + "% chg=" + charging);
        }
    }

    private void applyOrientationInternal(String mode) {
        if ("portrait".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        } else if ("landscape".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    private void dispatchTimeTick(long epochMs) {
        safeEvalJs("window.__neoOnTimeTick && window.__neoOnTimeTick(" + epochMs + ");");
    }

    private void safeEvalJs(String script) {
        if (isActivityDestroyed) return;
        runOnUiThread(() -> {
            if (!isActivityDestroyed && webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    // ---- NeoBridge.HostCallback ----

    @Override
    public void onApplyWindowState() {
        runOnUiThread(this::applyWindowPolicy);
    }

    @Override
    public void onApplyOrientation(String mode) {
        runOnUiThread(() -> {
            if (!isActivityDestroyed) {
                applyOrientationInternal(mode);
            }
        });
    }

    @Override
    public int getSystemScreenOffTimeoutMs() {
        try {
            return Settings.System.getInt(
                    getContentResolver(), Settings.System.SCREEN_OFF_TIMEOUT, -1);
        } catch (Exception e) {
            return -1;
        }
    }

    @Override
    public boolean isKeepScreenOnApplied() {
        return keepScreenOnApplied;
    }

    @Override
    public void onDispatchProxyResponse(String resJson) {
        String quoted = JSONObject.quote(resJson == null ? "{}" : resJson);
        safeEvalJs("window.__neoOnProxyResponse && window.__neoOnProxyResponse(" + quoted + ");");
    }

    @Override
    public void onDispatchRuntimeState(String stateJson) {
        String quoted = JSONObject.quote(stateJson == null ? "{}" : stateJson);
        safeEvalJs("window.__neoOnRuntimeStateChange && window.__neoOnRuntimeStateChange(" + quoted + ");");
    }
}
