package com.neo2calendar.shell;

import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Single authorized backend HTTP proxy for Android Native Shell (Spec 4.2 & 4.3).
 * - Enforces /api/v1/* path prefix and strict header allowlist.
 * - Injects Bearer token exclusively in Java (never exposed to JS).
 * - Disables automatic redirects so Authorization is never leaked cross-origin.
 * - Enforces MIME and 2MB binary safety cap for authenticated gallery images.
 */
public class BackendProxyClient {

    public interface ResponseCallback {
        void onResponse(String resJson);
    }

    public static final int MAX_BINARY_BYTES = 2 * 1024 * 1024;
    public static final int MAX_JSON_BYTES = 1024 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 5000;
    private static final int READ_TIMEOUT_MS = 8000;

    private static final Set<String> ALLOWED_METHODS = new HashSet<>(
            Arrays.asList("GET", "POST", "PATCH", "DELETE")
    );
    private static final Set<String> ALLOWED_HEADERS = new HashSet<>(
            Arrays.asList("content-type", "if-match", "x-operation-id")
    );
    private static final Set<String> ALLOWED_IMAGE_MIMES = new HashSet<>(
            Arrays.asList("image/png", "image/jpeg", "image/webp")
    );

    private final SecureCredentialStore credentialStore;
    private final ExecutorService executor = createIdleExpiringPool(2);

    private static ThreadPoolExecutor createIdleExpiringPool(int concurrency) {
        ThreadPoolExecutor pool = new ThreadPoolExecutor(
                concurrency,
                concurrency,
                30L,
                TimeUnit.SECONDS,
                new LinkedBlockingQueue<>()
        );
        pool.allowCoreThreadTimeOut(true);
        return pool;
    }

    public BackendProxyClient(SecureCredentialStore credentialStore) {
        this.credentialStore = credentialStore;
    }

    public void executeAsync(
            String requestId,
            String method,
            String path,
            String bodyJson,
            String headersJson,
            String responseType,
            ResponseCallback callback
    ) {
        executor.execute(() -> {
            String resultJson = executeSync(requestId, method, path, bodyJson, headersJson, responseType);
            if (callback != null) {
                callback.onResponse(resultJson);
            }
        });
    }

    private String executeSync(
            String requestId,
            String method,
            String path,
            String bodyJson,
            String headersJson,
            String responseType
    ) {
        String safeReqId = requestId == null ? "" : requestId;
        String upperMethod = method == null ? "" : method.trim().toUpperCase(Locale.US);
        String normRespType = responseType == null ? "json" : responseType.trim().toLowerCase(Locale.US);

        if (!isAllowedMethod(upperMethod)) {
            return buildErrorJson(safeReqId, 400, "INVALID_METHOD", "Unsupported HTTP method");
        }
        if (!isValidApiPath(path)) {
            return buildErrorJson(safeReqId, 400, "INVALID_PATH", "Backend path must start with /api/v1/");
        }
        if (!isAllowedResponseType(normRespType)) {
            return buildErrorJson(safeReqId, 400, "INVALID_RESPONSE_TYPE", "responseType must be json or binary");
        }

        String baseUrl = credentialStore.getBaseUrl();
        if (baseUrl == null || !baseUrl.startsWith("https://")) {
            return buildErrorJson(safeReqId, 0, "NOT_CONFIGURED", "HTTPS backend is not configured");
        }

        Map<String, String> safeHeaders = filterAllowedHeaders(headersJson);
        String token = credentialStore.getTokenInternal();

        HttpURLConnection conn = null;
        try {
            URL target = new URL(baseUrl + path);
            conn = (HttpURLConnection) target.openConnection();
            conn.setRequestMethod(upperMethod);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "Neo2CalendarShell/1.0");

            for (Map.Entry<String, String> entry : safeHeaders.entrySet()) {
                conn.setRequestProperty(entry.getKey(), entry.getValue());
            }
            if (token != null && !token.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + token);
            }

            boolean hasBody = ("POST".equals(upperMethod) || "PATCH".equals(upperMethod))
                    && bodyJson != null && !bodyJson.isEmpty();
            if (hasBody) {
                if (!safeHeaders.containsKey("Content-Type")) {
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                }
                conn.setDoOutput(true);
                byte[] payloadBytes = bodyJson.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(payloadBytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(payloadBytes);
                }
            }

            int status = conn.getResponseCode();
            if (status >= 300 && status < 400) {
                return buildErrorJson(safeReqId, status, "REDIRECT_BLOCKED",
                        "Redirects are blocked on authenticated backend requests");
            }

            String contentType = conn.getContentType();
            if (contentType == null) {
                contentType = "";
            }
            boolean ok = status >= 200 && status < 300;
            InputStream stream = ok ? conn.getInputStream() : conn.getErrorStream();

            if ("binary".equals(normRespType)) {
                if (!ok) {
                    return buildErrorJson(safeReqId, status, "HTTP_ERROR", "HTTP " + status);
                }
                String baseMime = extractBaseMime(contentType);
                if (!isAllowedImageMime(baseMime)) {
                    return buildErrorJson(safeReqId, 415, "UNSUPPORTED_MIME", "Unsupported image MIME: " + baseMime);
                }
                byte[] bytes = readBoundedBytes(stream, MAX_BINARY_BYTES);
                if (bytes == null) {
                    return buildErrorJson(safeReqId, 413, "PAYLOAD_TOO_LARGE", "Image exceeds 2MB safety cap");
                }
                JSONObject res = new JSONObject();
                res.put("requestId", safeReqId);
                res.put("ok", true);
                res.put("status", status);
                res.put("contentType", baseMime);
                res.put("bodyBase64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                return res.toString();
            } else {
                byte[] bytes = readBoundedBytes(stream, MAX_JSON_BYTES);
                if (bytes == null) {
                    return buildErrorJson(safeReqId, 413, "PAYLOAD_TOO_LARGE", "JSON response exceeds 1MB limit");
                }
                String bodyText = new String(bytes, StandardCharsets.UTF_8);
                JSONObject res = new JSONObject();
                res.put("requestId", safeReqId);
                res.put("ok", ok);
                res.put("status", status);
                res.put("contentType", contentType);
                res.put("bodyText", bodyText);
                if (!ok) {
                    res.put("errorCode", "HTTP_" + status);
                    res.put("errorMessage", "HTTP " + status);
                }
                return res.toString();
            }
        } catch (Exception e) {
            return buildErrorJson(safeReqId, 0, "NETWORK_ERROR", e.getMessage() != null ? e.getMessage() : "Request failed");
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public void shutdown() {
        executor.shutdownNow();
    }

    // ---- Pure static validation helpers (unit tested) ----

    public static boolean isAllowedMethod(String method) {
        return method != null && ALLOWED_METHODS.contains(method.toUpperCase(Locale.US));
    }

    public static boolean isAllowedResponseType(String responseType) {
        return "json".equals(responseType) || "binary".equals(responseType);
    }

    public static boolean isValidApiPath(String path) {
        if (path == null || path.length() > 512) return false;
        if (!path.startsWith("/api/v1/")) return false;
        if (path.contains("..") || path.contains("//") || path.contains("\\")) return false;
        for (int i = 0; i < path.length(); i++) {
            char c = path.charAt(i);
            if (c <= 0x20 || c == 0x7F) return false;
        }
        return true;
    }

    public static boolean isAllowedImageMime(String baseMime) {
        return baseMime != null && ALLOWED_IMAGE_MIMES.contains(baseMime.toLowerCase(Locale.US));
    }

    public static String extractBaseMime(String contentType) {
        if (contentType == null) return "";
        int semi = contentType.indexOf(';');
        String base = semi >= 0 ? contentType.substring(0, semi) : contentType;
        return base.trim().toLowerCase(Locale.US);
    }

    public static Map<String, String> filterAllowedHeaders(String headersJson) {
        Map<String, String> out = new HashMap<>();
        if (headersJson == null || headersJson.trim().isEmpty()) {
            return out;
        }
        try {
            JSONObject obj = new JSONObject(headersJson);
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                if (k == null) continue;
                String lower = k.trim().toLowerCase(Locale.US);
                if (!ALLOWED_HEADERS.contains(lower)) continue;
                String val = obj.optString(k, "");
                if (val.contains("\r") || val.contains("\n") || val.length() > 256) continue;
                if ("content-type".equals(lower)) out.put("Content-Type", val);
                else if ("if-match".equals(lower)) out.put("If-Match", val);
                else if ("x-operation-id".equals(lower)) out.put("X-Operation-Id", val);
            }
        } catch (JSONException ignored) {
            // ignore malformed header json
        }
        return out;
    }

    static byte[] readBoundedBytes(InputStream is, int maxBytes) throws IOException {
        if (is == null) return new byte[0];
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = is.read(buf)) != -1) {
            total += n;
            if (total > maxBytes) {
                return null;
            }
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    private static String buildErrorJson(String requestId, int status, String code, String message) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("requestId", requestId);
            obj.put("ok", false);
            obj.put("status", status);
            obj.put("contentType", "");
            obj.put("errorCode", code);
            obj.put("errorMessage", message);
        } catch (JSONException ignored) {
            // unreachable
        }
        return obj.toString();
    }
}
