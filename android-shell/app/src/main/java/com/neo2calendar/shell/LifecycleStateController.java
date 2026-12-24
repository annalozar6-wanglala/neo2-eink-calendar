package com.neo2calendar.shell;

import android.content.Context;
import android.content.SharedPreferences;
import android.view.WindowManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Authoritative Android runtime lifecycle & night policy state machine (Spec 7.1).
 * Strict priority: BACKGROUND > NIGHT_SLEEP_ALLOWED / NIGHT_DIM > ACTIVE.
 */
public class LifecycleStateController {

    public enum RuntimeState {
        ACTIVE,
        NIGHT_DIM,
        NIGHT_SLEEP_ALLOWED,
        BACKGROUND
    }

    public static final class NightPolicy {
        public final String mode; // "off" | "dim" | "release"
        public final String start; // "HH:mm"
        public final String end; // "HH:mm"
        public final float dimLevel; // 0.0f .. 1.0f

        public NightPolicy(String mode, String start, String end, float dimLevel) {
            this.mode = normalizeMode(mode);
            this.start = normalizeTime(start, "23:00");
            this.end = normalizeTime(end, "07:00");
            this.dimLevel = clampFloat(dimLevel, 0.01f, 1.0f, 0.08f);
        }

        public static NightPolicy defaultPolicy() {
            return new NightPolicy("release", "23:00", "07:00", 0.08f);
        }

        public static NightPolicy fromJson(String raw) {
            if (raw == null || raw.trim().isEmpty()) {
                return defaultPolicy();
            }
            try {
                JSONObject obj = new JSONObject(raw);
                String mode = obj.optString("mode", "release");
                String start = obj.optString("start", "23:00");
                String end = obj.optString("end", "07:00");
                double dim = obj.optDouble("dimLevel", 0.08);
                return new NightPolicy(mode, start, end, (float) dim);
            } catch (JSONException e) {
                return defaultPolicy();
            }
        }

        public String toJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("mode", mode);
                obj.put("start", start);
                obj.put("end", end);
                obj.put("dimLevel", Math.round(dimLevel * 1000.0) / 1000.0);
            } catch (JSONException ignored) {
                // unreachable with primitive values
            }
            return obj.toString();
        }
    }

    private static final String PREFS_NAME = "neo2_shell_prefs";
    private static final String KEY_NIGHT_POLICY = "night_policy_json";
    private static final String KEY_KEEP_SCREEN_ON_MODE = "keep_screen_on_mode";
    private static final int MAX_LIFECYCLE_LOGS = 30;

    private final SharedPreferences prefs;
    private NightPolicy nightPolicy;
    private String keepScreenOnMode;
    private boolean isForeground = false;
    private boolean isCharging = false;
    private float requestedBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
    private RuntimeState currentState = RuntimeState.BACKGROUND;
    private long updatedAtMs = System.currentTimeMillis();
    private final List<String> lifecycleLogs = new ArrayList<>();

    public LifecycleStateController(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.nightPolicy = NightPolicy.fromJson(prefs.getString(KEY_NIGHT_POLICY, null));
        this.keepScreenOnMode = normalizeKeepScreenOnMode(prefs.getString(KEY_KEEP_SCREEN_ON_MODE, "daytime"));
    }

    public static String normalizeKeepScreenOnMode(String mode) {
        if ("daytime".equals(mode) || "charging_only".equals(mode) || "never".equals(mode)) {
            return mode;
        }
        return "daytime";
    }

    public synchronized boolean setKeepScreenOnMode(String mode) {
        if (!"daytime".equals(mode) && !"charging_only".equals(mode) && !"never".equals(mode)) {
            return false;
        }
        this.keepScreenOnMode = mode;
        this.prefs.edit().putString(KEY_KEEP_SCREEN_ON_MODE, mode).apply();
        return true;
    }

    public synchronized String getKeepScreenOnMode() {
        return keepScreenOnMode;
    }

    public synchronized boolean setCharging(boolean charging) {
        boolean changed = this.isCharging != charging;
        this.isCharging = charging;
        return changed;
    }

    public synchronized boolean isCharging() {
        return isCharging;
    }

    public synchronized void recordLifecycleEvent(String message) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        lifecycleLogs.add(ts + " " + (message == null ? "" : message));
        while (lifecycleLogs.size() > MAX_LIFECYCLE_LOGS) {
            lifecycleLogs.remove(0);
        }
    }

    public synchronized List<String> getLifecycleEventsSnapshot() {
        return new ArrayList<>(lifecycleLogs);
    }

    public synchronized boolean setNightPolicyJson(String policyJson) {
        if (policyJson == null || policyJson.trim().isEmpty()) {
            return false;
        }
        try {
            JSONObject obj = new JSONObject(policyJson);
            String mode = obj.optString("mode", "");
            if (!"off".equals(mode) && !"dim".equals(mode) && !"release".equals(mode)) {
                return false;
            }
            String start = obj.optString("start", "23:00");
            String end = obj.optString("end", "07:00");
            if (parseMinuteOfDay(start, -1) < 0 || parseMinuteOfDay(end, -1) < 0) {
                return false;
            }
            double dimLevel = obj.optDouble("dimLevel", 0.08);
            if (Double.isNaN(dimLevel) || dimLevel < 0.0 || dimLevel > 1.0) {
                return false;
            }
            NightPolicy next = new NightPolicy(mode, start, end, (float) dimLevel);
            this.nightPolicy = next;
            this.prefs.edit().putString(KEY_NIGHT_POLICY, next.toJson()).apply();
            recalculateNow();
            return true;
        } catch (JSONException e) {
            return false;
        }
    }

    public synchronized NightPolicy getNightPolicy() {
        return nightPolicy;
    }

    public synchronized String getNightPolicyJson() {
        return nightPolicy.toJson();
    }

    public synchronized boolean setRequestedBrightness(float brightness) {
        if (Float.isNaN(brightness)) {
            return false;
        }
        if (brightness == -1.0f) {
            this.requestedBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            return true;
        }
        if (brightness < 0.0f || brightness > 1.0f) {
            return false;
        }
        this.requestedBrightness = brightness;
        return true;
    }

    public synchronized boolean setForeground(boolean foreground) {
        this.isForeground = foreground;
        return recalculateNow();
    }

    public synchronized boolean recalculateNow() {
        Calendar cal = Calendar.getInstance();
        int minuteOfDay = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        RuntimeState next = evaluateState(isForeground, minuteOfDay, nightPolicy);
        boolean changed = (next != currentState);
        currentState = next;
        updatedAtMs = System.currentTimeMillis();
        return changed;
    }

    public synchronized RuntimeState getCurrentState() {
        return currentState;
    }

    public synchronized String getRuntimeStateJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("state", currentState.name());
            obj.put("updatedAtMs", updatedAtMs);
        } catch (JSONException ignored) {
            // unreachable
        }
        return obj.toString();
    }

    public synchronized boolean shouldKeepScreenOn() {
        return shouldKeepScreenOn(currentState, keepScreenOnMode, isCharging);
    }

    public synchronized float getEffectiveWindowBrightness() {
        return resolveWindowBrightness(requestedBrightness, currentState, nightPolicy);
    }

    // ---- Pure static deterministic state helpers (unit tested) ----

    public static RuntimeState evaluateState(boolean isForeground, int currentMinuteOfDay, NightPolicy policy) {
        if (!isForeground) {
            return RuntimeState.BACKGROUND;
        }
        if (policy != null && !"off".equals(policy.mode)) {
            int startMin = parseMinuteOfDay(policy.start, 23 * 60);
            int endMin = parseMinuteOfDay(policy.end, 7 * 60);
            if (isInNightWindow(currentMinuteOfDay, startMin, endMin)) {
                if ("release".equals(policy.mode)) {
                    return RuntimeState.NIGHT_SLEEP_ALLOWED;
                }
                if ("dim".equals(policy.mode)) {
                    return RuntimeState.NIGHT_DIM;
                }
            }
        }
        return RuntimeState.ACTIVE;
    }

    public static boolean isInNightWindow(int currentMinuteOfDay, int startMinute, int endMinute) {
        if (startMinute == endMinute) {
            return false;
        }
        if (startMinute < endMinute) {
            return currentMinuteOfDay >= startMinute && currentMinuteOfDay < endMinute;
        }
        // Overnight window (e.g. 23:00 -> 07:00)
        return currentMinuteOfDay >= startMinute || currentMinuteOfDay < endMinute;
    }

    public static boolean shouldKeepScreenOn(RuntimeState state) {
        return state == RuntimeState.ACTIVE || state == RuntimeState.NIGHT_DIM;
    }

    public static boolean shouldKeepScreenOn(RuntimeState state, String keepScreenOnMode, boolean isCharging) {
        if ("never".equals(keepScreenOnMode)) {
            return false;
        }
        if ("charging_only".equals(keepScreenOnMode)) {
            return isCharging && (state == RuntimeState.ACTIVE || state == RuntimeState.NIGHT_DIM);
        }
        // "daytime" or unknown fallback
        return state == RuntimeState.ACTIVE || state == RuntimeState.NIGHT_DIM;
    }

    public static float resolveWindowBrightness(float requestedUserBrightness, RuntimeState state, NightPolicy policy) {
        if (state == RuntimeState.BACKGROUND || state == RuntimeState.NIGHT_SLEEP_ALLOWED) {
            return WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        }
        if (state == RuntimeState.NIGHT_DIM) {
            if (requestedUserBrightness < 0.0f) {
                return WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            }
            float cap = policy != null ? policy.dimLevel : 0.08f;
            return Math.min(requestedUserBrightness, cap);
        }
        return requestedUserBrightness;
    }

    public static int parseMinuteOfDay(String hhmm, int fallback) {
        if (hhmm == null) return fallback;
        String trimmed = hhmm.trim();
        if (!trimmed.matches("^\\d{2}:\\d{2}$")) return fallback;
        int hh = Integer.parseInt(trimmed.substring(0, 2));
        int mm = Integer.parseInt(trimmed.substring(3, 5));
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
        return hh * 60 + mm;
    }

    private static String normalizeMode(String mode) {
        if ("off".equals(mode) || "dim".equals(mode) || "release".equals(mode)) {
            return mode;
        }
        return "release";
    }

    private static String normalizeTime(String hhmm, String fallback) {
        return parseMinuteOfDay(hhmm, -1) >= 0 ? hhmm.trim() : fallback;
    }

    private static float clampFloat(float value, float min, float max, float fallback) {
        if (Float.isNaN(value) || Float.isInfinite(value)) return fallback;
        return Math.max(min, Math.min(max, value));
    }
}
