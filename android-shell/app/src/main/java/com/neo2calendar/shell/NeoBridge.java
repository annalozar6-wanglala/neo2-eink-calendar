package com.neo2calendar.shell;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;

import androidx.webkit.WebViewCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/**
 * Hardened JSBridge exposed as window.NeoBridge (Spec 4.3).
 * Validates all arguments, enforces rate limits, dispatches UI actions via HostCallback,
 * and never exposes raw Keystore Bearer tokens to JS.
 */
public class NeoBridge {

    public interface HostCallback {
        void onApplyWindowState();
        void onApplyOrientation(String mode);
        void onDispatchProxyResponse(String resJson);
        void onDispatchRuntimeState(String stateJson);
        int getSystemScreenOffTimeoutMs();
        boolean isKeepScreenOnApplied();
    }

    private static final String PREFS_NAME = "neo2_shell_prefs";
    private static final String KEY_ORIENTATION_MODE = "orientation_mode";
    private static final long TTS_MIN_INTERVAL_MS = 3000L;
    private static final int TTS_MAX_CHARS = 80;

    private final Context appContext;
    private final LifecycleStateController lifecycleController;
    private final SecureCredentialStore credentialStore;
    private final BackendProxyClient proxyClient;
    private final HostCallback hostCallback;
    private final SharedPreferences prefs;

    private final Object ttsLock = new Object();
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private boolean isShutdown = false;
    private long lastSpeakElapsedMs = 0L;

    public NeoBridge(
            Context context,
            LifecycleStateController lifecycleController,
            SecureCredentialStore credentialStore,
            BackendProxyClient proxyClient,
            HostCallback hostCallback
    ) {
        this.appContext = context.getApplicationContext();
        this.lifecycleController = lifecycleController;
        this.credentialStore = credentialStore;
        this.proxyClient = proxyClient;
        this.hostCallback = hostCallback;
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private void initTtsLocked() {
        try {
            final TextToSpeech[] createdRef = new TextToSpeech[1];
            TextToSpeech created = new TextToSpeech(appContext, status -> {
                synchronized (ttsLock) {
                    TextToSpeech instance = createdRef[0] != null ? createdRef[0] : tts;
                    if (isShutdown) {
                        if (instance != null) {
                            try {
                                instance.stop();
                                instance.shutdown();
                            } catch (Exception ignored) {
                                // ignore teardown failure
                            }
                        }
                        return;
                    }
                    if (instance == null || tts != instance) {
                        return;
                    }
                    if (status == TextToSpeech.SUCCESS) {
                        int langRes = instance.setLanguage(Locale.SIMPLIFIED_CHINESE);
                        ttsReady = (langRes != TextToSpeech.LANG_MISSING_DATA
                                && langRes != TextToSpeech.LANG_NOT_SUPPORTED);
                        if (!ttsReady) {
                            int fallbackRes = instance.setLanguage(Locale.getDefault());
                            ttsReady = (fallbackRes != TextToSpeech.LANG_MISSING_DATA
                                    && fallbackRes != TextToSpeech.LANG_NOT_SUPPORTED);
                        }
                    } else {
                        ttsReady = false;
                    }
                }
            });
            createdRef[0] = created;
            tts = created;
        } catch (Exception e) {
            ttsReady = false;
            tts = null;
        }
    }

    public String getSavedOrientationMode() {
        String mode = prefs.getString(KEY_ORIENTATION_MODE, "auto");
        if ("portrait".equals(mode) || "landscape".equals(mode)) {
            return mode;
        }
        return "auto";
    }

    @JavascriptInterface
    public String getBatteryInfo() {
        int levelPct = -1;
        boolean charging = false;
        try {
            IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent status = appContext.registerReceiver(null, filter);
            if (status != null) {
                levelPct = MainActivity.extractBatteryLevelPct(status);
                charging = MainActivity.isBatteryIntentCharging(status);
            }
        } catch (Exception ignored) {
            // fallback to unknown
        }

        JSONObject obj = new JSONObject();
        try {
            obj.put("level", levelPct >= 0 ? levelPct : JSONObject.NULL);
            obj.put("charging", charging);
        } catch (JSONException ignored) {
            // unreachable
        }
        return obj.toString();
    }

    @JavascriptInterface
    public String getCapabilities() {
        String wvPkg = "unknown";
        String wvVer = "unknown";
        try {
            PackageInfo pkg = WebViewCompat.getCurrentWebViewPackage(appContext);
            if (pkg != null) {
                wvPkg = pkg.packageName != null ? pkg.packageName : "unknown";
                wvVer = pkg.versionName != null ? pkg.versionName : "unknown";
            }
        } catch (Exception ignored) {
            // keep defaults
        }

        JSONObject caps = new JSONObject();
        JSONObject root = new JSONObject();
        try {
            caps.put("brightness", true);
            caps.put("tts", ttsReady);
            caps.put("orientationLock", true);
            caps.put("frontlight", false);

            root.put("isNativeShell", true);
            root.put("appVersion", BuildConfig.VERSION_NAME);
            root.put("androidSdk", Build.VERSION.SDK_INT);
            root.put("webViewPackage", wvPkg);
            root.put("webViewVersion", wvVer);
            root.put("orientationMode", getSavedOrientationMode());
            root.put("capabilities", caps);
        } catch (JSONException ignored) {
            // unreachable
        }
        return root.toString();
    }

    @JavascriptInterface
    public String getRuntimeState() {
        return lifecycleController.getRuntimeStateJson();
    }

    @JavascriptInterface
    public boolean setScreenBrightness(double brightness) {
        if (Double.isNaN(brightness) || Double.isInfinite(brightness)) {
            return false;
        }
        boolean accepted = lifecycleController.setRequestedBrightness((float) brightness);
        if (accepted && hostCallback != null) {
            hostCallback.onApplyWindowState();
        }
        return accepted;
    }

    @JavascriptInterface
    public boolean setOrientationMode(String mode) {
        if (!"auto".equals(mode) && !"portrait".equals(mode) && !"landscape".equals(mode)) {
            return false;
        }
        prefs.edit().putString(KEY_ORIENTATION_MODE, mode).apply();
        if (hostCallback != null) {
            hostCallback.onApplyOrientation(mode);
        }
        return true;
    }

    @JavascriptInterface
    public String getOrientationMode() {
        return getSavedOrientationMode();
    }

    @JavascriptInterface
    public boolean setNightPolicy(String policyJson) {
        boolean ok = lifecycleController.setNightPolicyJson(policyJson);
        if (ok && hostCallback != null) {
            hostCallback.onApplyWindowState();
            hostCallback.onDispatchRuntimeState(lifecycleController.getRuntimeStateJson());
        }
        return ok;
    }

    @JavascriptInterface
    public String getNightPolicy() {
        return lifecycleController.getNightPolicyJson();
    }

    @JavascriptInterface
    public boolean setKeepScreenOnMode(String mode) {
        boolean accepted = lifecycleController.setKeepScreenOnMode(mode);
        if (accepted && hostCallback != null) {
            hostCallback.onApplyWindowState();
        }
        return accepted;
    }

    @JavascriptInterface
    public String getKeepScreenOnMode() {
        return lifecycleController.getKeepScreenOnMode();
    }

    @JavascriptInterface
    public String getPowerDiagnostics() {
        JSONObject obj = new JSONObject();
        try {
            int screenOffTimeoutMs = hostCallback != null
                    ? hostCallback.getSystemScreenOffTimeoutMs() : -1;
            boolean keepScreenOnActive = hostCallback != null
                    && hostCallback.isKeepScreenOnApplied();
            int batteryLevel = -1;
            try {
                IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
                Intent status = appContext.registerReceiver(null, filter);
                if (status != null) {
                    batteryLevel = MainActivity.extractBatteryLevelPct(status);
                }
            } catch (Exception ignored) {
                // unknown battery
            }

            obj.put("screenOffTimeoutMs", screenOffTimeoutMs);
            obj.put("keepScreenOnActive", keepScreenOnActive);
            obj.put("keepScreenOnMode", lifecycleController.getKeepScreenOnMode());
            obj.put("runtimeState", lifecycleController.getCurrentState().name());
            try {
                obj.put("nightPolicy", new JSONObject(lifecycleController.getNightPolicyJson()));
            } catch (JSONException e) {
                obj.put("nightPolicy", JSONObject.NULL);
            }
            obj.put("batteryLevel", batteryLevel >= 0 ? batteryLevel : JSONObject.NULL);
            obj.put("charging", lifecycleController.isCharging());
            obj.put("lifecycleLogs",
                    new JSONArray(lifecycleController.getLifecycleEventsSnapshot()));
        } catch (JSONException ignored) {
            // unreachable with primitive values
        }
        return obj.toString();
    }

    @JavascriptInterface
    public boolean configureBackend(String httpsBaseUrl, String tokenOrEmpty) {
        return credentialStore.configureBackend(httpsBaseUrl, tokenOrEmpty);
    }

    @JavascriptInterface
    public String getBackendStatus() {
        return credentialStore.getStatusJson();
    }

    @JavascriptInterface
    public boolean clearBackendCredentials() {
        return credentialStore.clear();
    }

    @JavascriptInterface
    public void proxyBackendRequest(
            String requestId,
            String method,
            String path,
            String bodyJson,
            String headersJson,
            String responseType
    ) {
        proxyClient.executeAsync(requestId, method, path, bodyJson, headersJson, responseType, resJson -> {
            if (hostCallback != null) {
                hostCallback.onDispatchProxyResponse(resJson);
            }
        });
    }

    @JavascriptInterface
    public boolean speak(String text) {
        synchronized (ttsLock) {
            if (isShutdown) {
                return false;
            }
            if (tts == null) {
                initTtsLocked();
                return false;
            }
            if (!ttsReady) {
                return false;
            }
            return speakLocked(text);
        }
    }

    private boolean speakLocked(String text) {
        if (lifecycleController.getCurrentState() != LifecycleStateController.RuntimeState.ACTIVE) {
            return false;
        }
        if (text == null || text.trim().isEmpty()) {
            return false;
        }
        long now = SystemClock.elapsedRealtime();
        if (lastSpeakElapsedMs > 0 && (now - lastSpeakElapsedMs) < TTS_MIN_INTERVAL_MS) {
            return false;
        }
        lastSpeakElapsedMs = now;
        String clipped = text.trim();
        if (clipped.length() > TTS_MAX_CHARS) {
            clipped = clipped.substring(0, TTS_MAX_CHARS);
        }
        int result = tts.speak(clipped, TextToSpeech.QUEUE_FLUSH, null, "neo2_tts_" + now);
        return result == TextToSpeech.SUCCESS;
    }

    public void shutdown() {
        synchronized (ttsLock) {
            isShutdown = true;
            ttsReady = false;
            if (tts != null) {
                try {
                    tts.stop();
                    tts.shutdown();
                } catch (Exception ignored) {
                    // ignore
                }
                tts = null;
            }
        }
    }
}
