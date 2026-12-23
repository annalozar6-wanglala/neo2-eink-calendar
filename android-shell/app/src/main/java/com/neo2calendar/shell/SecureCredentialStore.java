package com.neo2calendar.shell;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import org.json.JSONException;
import org.json.JSONObject;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/**
 * Android Keystore backed backend URL & Bearer token store (Spec 4.2).
 * - Enforces HTTPS-only backendBaseUrl.
 * - Automatically clears previous Bearer token whenever origin changes.
 * - Never exposes raw Bearer token to WebView JS.
 */
public class SecureCredentialStore {

    private static final String TAG = "SecureCredentialStore";
    private static final String PREFS_FILE = "neo2_secure_credentials";
    private static final String KEY_BASE_URL = "backend_base_url";
    private static final String KEY_ORIGIN = "backend_origin";
    private static final String KEY_TOKEN = "backend_bearer_token";

    private SharedPreferences encryptedPrefs;

    public SecureCredentialStore(Context context) {
        try {
            MasterKey masterKey = new MasterKey.Builder(context.getApplicationContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            this.encryptedPrefs = EncryptedSharedPreferences.create(
                    context.getApplicationContext(),
                    PREFS_FILE,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Exception e) {
            Log.e(TAG, "Failed to initialize EncryptedSharedPreferences; secure storage disabled", e);
            this.encryptedPrefs = null;
        }
    }

    public synchronized boolean isAvailable() {
        return encryptedPrefs != null;
    }

    public synchronized boolean configureBackend(String httpsBaseUrl, String tokenOrEmpty) {
        if (encryptedPrefs == null) {
            return false;
        }
        String trimmedUrl = httpsBaseUrl == null ? "" : httpsBaseUrl.trim();
        if (trimmedUrl.isEmpty()) {
            return clear();
        }
        String normalized = normalizeHttpsBaseUrl(trimmedUrl);
        if (normalized == null) {
            return false;
        }
        String nextOrigin = extractOrigin(normalized);
        if (nextOrigin == null) {
            return false;
        }

        String prevOrigin = encryptedPrefs.getString(KEY_ORIGIN, "");
        SharedPreferences.Editor editor = encryptedPrefs.edit();
        editor.putString(KEY_BASE_URL, normalized);
        editor.putString(KEY_ORIGIN, nextOrigin);

        boolean originChanged = !nextOrigin.equals(prevOrigin);
        if (originChanged) {
            editor.remove(KEY_TOKEN);
        }

        String trimmedToken = tokenOrEmpty == null ? "" : tokenOrEmpty.trim();
        if (!trimmedToken.isEmpty()) {
            editor.putString(KEY_TOKEN, trimmedToken);
        }

        editor.apply();
        return true;
    }

    public synchronized String getBaseUrl() {
        if (encryptedPrefs == null) return "";
        return encryptedPrefs.getString(KEY_BASE_URL, "");
    }

    public synchronized boolean hasToken() {
        if (encryptedPrefs == null) return false;
        String token = encryptedPrefs.getString(KEY_TOKEN, "");
        return token != null && !token.isEmpty();
    }

    synchronized String getTokenInternal() {
        if (encryptedPrefs == null) return "";
        return encryptedPrefs.getString(KEY_TOKEN, "");
    }

    public synchronized boolean clear() {
        if (encryptedPrefs == null) return false;
        encryptedPrefs.edit()
                .remove(KEY_BASE_URL)
                .remove(KEY_ORIGIN)
                .remove(KEY_TOKEN)
                .apply();
        return true;
    }

    public synchronized String getStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("baseUrl", getBaseUrl());
            obj.put("hasToken", hasToken());
            obj.put("keystoreAvailable", isAvailable());
        } catch (JSONException ignored) {
            // unreachable
        }
        return obj.toString();
    }

    // ---- Pure static URL validation helpers (unit tested) ----

    public static String normalizeHttpsBaseUrl(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 512) return null;
        try {
            URI uri = new URI(trimmed);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || !"https".equalsIgnoreCase(scheme)) return null;
            if (host == null || host.trim().isEmpty()) return null;
            if (uri.getUserInfo() != null) return null;
            if (uri.getQuery() != null || uri.getFragment() != null) return null;

            StringBuilder sb = new StringBuilder();
            sb.append("https://").append(host.toLowerCase(Locale.US));
            if (uri.getPort() != -1 && uri.getPort() != 443) {
                sb.append(':').append(uri.getPort());
            }
            String path = uri.getPath();
            if (path != null && !path.isEmpty() && !"/".equals(path)) {
                if (path.contains("..")) return null;
                while (path.endsWith("/")) {
                    path = path.substring(0, path.length() - 1);
                }
                sb.append(path);
            }
            return sb.toString();
        } catch (URISyntaxException e) {
            return null;
        }
    }

    public static String extractOrigin(String normalizedHttpsUrl) {
        if (normalizedHttpsUrl == null) return null;
        try {
            URI uri = new URI(normalizedHttpsUrl);
            if (uri.getScheme() == null || uri.getHost() == null) return null;
            StringBuilder sb = new StringBuilder();
            sb.append(uri.getScheme().toLowerCase(Locale.US))
                    .append("://")
                    .append(uri.getHost().toLowerCase(Locale.US));
            if (uri.getPort() != -1 && uri.getPort() != 443) {
                sb.append(':').append(uri.getPort());
            }
            return sb.toString();
        } catch (URISyntaxException e) {
            return null;
        }
    }
}
