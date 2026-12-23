package com.neo2calendar.shell;

import android.net.Uri;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * In-APK native proxy for same-origin /api/preview/* endpoints on appassets.androidplatform.net.
 * Enables live AI/Tech daily briefs (QbitAI, ITHome, SSPai, HN) and daily high-res Bing/Wikimedia
 * gallery images with zero CORS canvas tainting, without requiring a separate Phase 3 backend.
 */
public class NativeFeedProxy {

    private static final long NEWS_CACHE_TTL_MS = 15 * 60 * 1000L;
    private static final long GALLERY_CACHE_TTL_MS = 30 * 60 * 1000L;
    private static final int FEED_TIMEOUT_MS = 4500;
    private static final int OVERSEAS_TIMEOUT_MS = 2200;
    private static final int IMAGE_TIMEOUT_MS = 10000;
    private static final int MAX_IMAGE_BYTES = 4 * 1024 * 1024;
    private static final int MAX_FEED_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;

    private static final Set<String> ALLOWED_IMAGE_HOSTS = new HashSet<>(
            Arrays.asList(
                    "cn.bing.com",
                    "www.bing.com",
                    "s.cn.bing.net",
                    "th.bing.com",
                    "mm.bing.net",
                    "upload.wikimedia.org"
            )
    );

    private static final Pattern AI_KEYWORDS_RE = Pattern.compile(
            "(AI|大模型|LLM|GPT|Claude|Gemini|DeepSeek|OpenAI|Anthropic|英伟达|NVIDIA|算力|智能体|Agent|机器人|芯片|开源|模型|算法|科技|苹果|华为|谷歌|微软|特斯拉|量子|具身|多模态|推理|编程|Cursor|Copilot|Qwen|千问|豆包|Kimi|Manus)",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern ITEM_PATTERN = Pattern.compile("<item\\b[^>]*>([\\s\\S]*?)</item>", Pattern.CASE_INSENSITIVE);
    private static final Pattern TITLE_PATTERN = Pattern.compile("<title[^>]*>([\\s\\S]*?)</title>", Pattern.CASE_INSENSITIVE);
    private static final Pattern LINK_PATTERN = Pattern.compile("<link[^>]*>([\\s\\S]*?)</link>", Pattern.CASE_INSENSITIVE);
    private static final Pattern PUBDATE_PATTERN = Pattern.compile("<pubDate[^>]*>([\\s\\S]*?)</pubDate>", Pattern.CASE_INSENSITIVE);
    private static final Pattern DESC_PATTERN = Pattern.compile("<description[^>]*>([\\s\\S]*?)</description>", Pattern.CASE_INSENSITIVE);
    private static final Pattern CDATA_PATTERN = Pattern.compile("<!\\[CDATA\\[([\\s\\S]*?)]]>");
    private static final Pattern HTML_TAG_PATTERN = Pattern.compile("<[^>]+>");
    private static final Pattern MULTI_SPACE_PATTERN = Pattern.compile("\\s+");

    private final ExecutorService executor = Executors.newFixedThreadPool(8);

    private volatile String cachedNewsJson = null;
    private volatile long cachedNewsTs = 0L;
    private volatile String cachedGalleryJson = null;
    private volatile long cachedGalleryTs = 0L;

    public static final class RssItem {
        public final String title;
        public final String link;
        public final String pubDate;
        public final String summary;
        public final String source;

        public RssItem(String title, String link, String pubDate, String summary, String source) {
            this.title = title;
            this.link = link;
            this.pubDate = pubDate;
            this.summary = summary;
            this.source = source;
        }
    }

    public WebResourceResponse handle(Uri uri) {
        if (uri == null || uri.getPath() == null) {
            return textResponse(404, "Not Found", "Not Found");
        }
        String path = uri.getPath();
        boolean force = "1".equals(uri.getQueryParameter("force")) || "true".equalsIgnoreCase(uri.getQueryParameter("force"));
        if ("/api/preview/news".equals(path)) {
            return handleNews(force);
        }
        if ("/api/preview/gallery".equals(path)) {
            return handleGallery(force);
        }
        if ("/api/preview/image".equals(path)) {
            return handleImage(uri.getQueryParameter("url"));
        }
        return textResponse(404, "Not Found", "Not Found");
    }

    private WebResourceResponse handleNews(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && cachedNewsJson != null && (now - cachedNewsTs) < NEWS_CACHE_TTL_MS) {
            return jsonResponse(200, cachedNewsJson, "max-age=300");
        }
        try {
            String json = fetchAggregatedAiNews();
            JSONObject parsed = new JSONObject(json);
            if (parsed.optJSONArray("items") != null && parsed.optJSONArray("items").length() > 0) {
                cachedNewsJson = json;
                cachedNewsTs = now;
            }
            return jsonResponse(200, json, "max-age=300");
        } catch (Exception e) {
            if (cachedNewsJson != null) {
                return jsonResponse(200, cachedNewsJson, "no-cache");
            }
            return jsonResponse(502, "{\"updatedAt\":\"\",\"items\":[]}", "no-store");
        }
    }

    private WebResourceResponse handleGallery(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && cachedGalleryJson != null && (now - cachedGalleryTs) < GALLERY_CACHE_TTL_MS) {
            return jsonResponse(200, cachedGalleryJson, "max-age=600");
        }
        try {
            String json = fetchDailyGalleryList();
            JSONObject parsed = new JSONObject(json);
            if (parsed.optJSONArray("items") != null && parsed.optJSONArray("items").length() > 0) {
                cachedGalleryJson = json;
                cachedGalleryTs = now;
            }
            return jsonResponse(200, json, "max-age=600");
        } catch (Exception e) {
            if (cachedGalleryJson != null) {
                return jsonResponse(200, cachedGalleryJson, "no-cache");
            }
            return jsonResponse(502, "{\"updatedAt\":\"\",\"items\":[]}", "no-store");
        }
    }

    private WebResourceResponse handleImage(String targetRaw) {
        if (!isAllowedImageUrl(targetRaw)) {
            return textResponse(403, "Forbidden", "Image host not allowed");
        }
        try {
            String currentUrl = targetRaw;
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                HttpURLConnection conn = openGetConnection(currentUrl, IMAGE_TIMEOUT_MS);
                try {
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String location = conn.getHeaderField("Location");
                        if (location == null || location.trim().isEmpty()) {
                            return textResponse(502, "Bad Gateway", "Empty redirect location");
                        }
                        URL resolved = new URL(new URL(currentUrl), location.trim());
                        currentUrl = resolved.toString();
                        if (!isAllowedImageUrl(currentUrl)) {
                            return textResponse(403, "Forbidden", "Redirect host not allowed");
                        }
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        return textResponse(code, "Upstream Error", "Upstream image error");
                    }
                    String ct = conn.getContentType();
                    String mime = ct != null ? ct.split(";")[0].trim().toLowerCase(Locale.US) : "image/jpeg";
                    if (!mime.startsWith("image/")) {
                        return textResponse(415, "Unsupported Media Type", "Unsupported media type");
                    }
                    byte[] bytes = readBounded(conn.getInputStream(), MAX_IMAGE_BYTES);
                    if (bytes == null) {
                        return textResponse(413, "Payload Too Large", "Image too large");
                    }
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Cache-Control", "public, max-age=86400");
                    return new WebResourceResponse(
                            mime,
                            null,
                            200,
                            "OK",
                            headers,
                            new ByteArrayInputStream(bytes)
                    );
                } finally {
                    conn.disconnect();
                }
            }
            return textResponse(502, "Bad Gateway", "Too many redirects");
        } catch (Exception e) {
            return textResponse(502, "Bad Gateway", "Image proxy failed");
        }
    }

    private String fetchAggregatedAiNews() throws Exception {
        long deadlineMs = System.currentTimeMillis() + 5000L;
        Future<String> qbitFuture = executor.submit(() -> fetchTextSafe("https://www.qbitai.com/feed", FEED_TIMEOUT_MS));
        Future<String> itFuture = executor.submit(() -> fetchTextSafe("https://www.ithome.com/rss/", FEED_TIMEOUT_MS));
        Future<String> sspaiFuture = executor.submit(() -> fetchTextSafe("https://sspai.com/feed", FEED_TIMEOUT_MS));
        Future<String> hnFuture = executor.submit(() -> fetchTextSafe(
                "https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&numericFilters=points%3E35&hitsPerPage=6",
                OVERSEAS_TIMEOUT_MS
        ));

        String qbitXml = awaitUntil(qbitFuture, deadlineMs);
        String itXml = awaitUntil(itFuture, deadlineMs);
        String sspaiXml = awaitUntil(sspaiFuture, deadlineMs);
        // Never let slow overseas HN stall already-fetched Chinese AI feeds
        long hnDeadline = (!qbitXml.isEmpty() || !itXml.isEmpty() || !sspaiXml.isEmpty())
                ? Math.min(deadlineMs, System.currentTimeMillis() + 500L)
                : deadlineMs;
        String hnJson = awaitUntil(hnFuture, hnDeadline);

        List<JSONObject> combined = new ArrayList<>();
        Set<String> seen = new HashSet<>();

        // 1. QbitAI (量子位)
        if (!qbitXml.isEmpty()) {
            for (RssItem it : parseRssItems(qbitXml, "量子位", 6)) {
                pushUniqueNews(combined, seen, it, "AI");
            }
        }

        // 2. IT之家 (AI keyword priority, fallback top headlines)
        if (!itXml.isEmpty()) {
            List<RssItem> itAll = parseRssItems(itXml, "IT之家", 24);
            List<RssItem> itAi = new ArrayList<>();
            for (RssItem it : itAll) {
                if (AI_KEYWORDS_RE.matcher(it.title).find()) {
                    itAi.add(it);
                    if (itAi.size() >= 6) break;
                }
            }
            List<RssItem> chosen = itAi.size() >= 3 ? itAi : itAll.subList(0, Math.min(5, itAll.size()));
            for (RssItem it : chosen) {
                String tag = AI_KEYWORDS_RE.matcher(it.title).find() ? "AI" : "科技";
                pushUniqueNews(combined, seen, it, tag);
            }
        }

        // 3. 少数派
        if (!sspaiXml.isEmpty()) {
            for (RssItem it : parseRssItems(sspaiXml, "少数派", 4)) {
                pushUniqueNews(combined, seen, it, "效率");
            }
        }

        // 4. Hacker News AI
        if (!hnJson.isEmpty()) {
            try {
                JSONObject hnObj = new JSONObject(hnJson);
                JSONArray hits = hnObj.optJSONArray("hits");
                if (hits != null) {
                    int limit = Math.min(4, hits.length());
                    for (int i = 0; i < limit; i++) {
                        JSONObject hit = hits.optJSONObject(i);
                        if (hit == null) continue;
                        String title = hit.optString("title", "").trim();
                        if (title.isEmpty()) continue;
                        String url = hit.optString("url", "").trim();
                        if (url.isEmpty()) {
                            url = "https://news.ycombinator.com/item?id=" + hit.optString("objectID", "");
                        }
                        RssItem item = new RssItem(title, url, hit.optString("created_at", ""), "", "HN");
                        pushUniqueNews(combined, seen, item, "全球AI");
                    }
                }
            } catch (Exception ignored) {
                // ignore malformed HN JSON
            }
        }

        List<JSONObject> interleaved = interleaveNews(combined, 16);
        JSONArray itemsArr = new JSONArray();
        for (JSONObject obj : interleaved) {
            itemsArr.put(obj);
        }

        JSONObject payload = new JSONObject();
        payload.put("updatedAt", formatIsoNowUtc());
        payload.put("items", itemsArr);
        return payload.toString();
    }

    private String fetchDailyGalleryList() throws Exception {
        Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Shanghai"));
        String y = String.format(Locale.US, "%04d", cal.get(Calendar.YEAR));
        String m = String.format(Locale.US, "%02d", cal.get(Calendar.MONTH) + 1);
        String d = String.format(Locale.US, "%02d", cal.get(Calendar.DAY_OF_MONTH));

        long deadlineMs = System.currentTimeMillis() + 5500L;
        // Primary: China-direct cn.bing.com (fast without VPN), with www.bing.com fallback if empty
        Future<String> bingFuture = executor.submit(() -> {
            String cn = fetchTextSafe(
                    "https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=zh-CN",
                    FEED_TIMEOUT_MS
            );
            if (!cn.isEmpty()) return cn;
            return fetchTextSafe(
                    "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=zh-CN",
                    OVERSEAS_TIMEOUT_MS
            );
        });
        // Bonus overseas source: short timeout so blocked Wikipedia in China never delays Bing
        Future<String> wikiFuture = executor.submit(() -> fetchTextSafe(
                "https://zh.wikipedia.org/api/rest_v1/feed/featured/" + y + "/" + m + "/" + d,
                OVERSEAS_TIMEOUT_MS
        ));

        String bingText = awaitUntil(bingFuture, deadlineMs);
        long wikiDeadline = !bingText.isEmpty()
                ? Math.min(deadlineMs, System.currentTimeMillis() + 350L)
                : Math.min(deadlineMs, System.currentTimeMillis() + 1500L);
        String wikiText = awaitUntil(wikiFuture, wikiDeadline);
        JSONArray items = new JSONArray();

        if (!bingText.isEmpty()) {
            try {
                JSONObject bingObj = new JSONObject(bingText);
                JSONArray images = bingObj.optJSONArray("images");
                if (images != null) {
                    for (int i = 0; i < images.length(); i++) {
                        JSONObject img = images.optJSONObject(i);
                        if (img == null) continue;
                        String rawUrl = img.optString("url", "").trim();
                        if (rawUrl.isEmpty()) continue;
                        String fullUrl = rawUrl.startsWith("http") ? rawUrl : "https://cn.bing.com" + rawUrl;
                        String rawCopy = img.optString("copyright", "");
                        String cleanDesc = rawCopy.replaceAll("\\s*\\(©[^)]*\\)\\s*$", "").trim();
                        String dateRaw = img.optString("enddate", img.optString("startdate", ""));
                        String fmtDate = dateRaw.length() == 8
                                ? dateRaw.substring(0, 4) + "-" + dateRaw.substring(4, 6) + "-" + dateRaw.substring(6, 8)
                                : y + "-" + m + "-" + d;
                        String title = img.optString("title", "").trim();
                        if (title.isEmpty()) {
                            title = !cleanDesc.isEmpty() ? cleanDesc : "Bing 每日精选";
                        }

                        JSONObject entry = new JSONObject();
                        entry.put("id", "bing-" + (!dateRaw.isEmpty() ? dateRaw : String.valueOf(i)));
                        entry.put("date", fmtDate);
                        entry.put("title", title);
                        entry.put("subtitle", !cleanDesc.isEmpty() ? cleanDesc : "Bing 每日高清摄影");
                        entry.put("credit", "Bing 每日一图");
                        entry.put("imageUrl", "/api/preview/image?url=" + URLEncoder.encode(fullUrl, "UTF-8"));
                        items.put(entry);
                    }
                }
            } catch (Exception ignored) {
                // ignore malformed Bing JSON
            }
        }

        if (!wikiText.isEmpty()) {
            try {
                JSONObject wikiObj = new JSONObject(wikiText);
                JSONObject wImg = wikiObj.optJSONObject("image");
                if (wImg != null) {
                    JSONObject thumb = wImg.optJSONObject("thumbnail");
                    JSONObject full = wImg.optJSONObject("image");
                    String rawUrl = thumb != null ? thumb.optString("source", "") : "";
                    if (rawUrl.isEmpty() && full != null) {
                        rawUrl = full.optString("source", "");
                    }
                    if (!rawUrl.isEmpty()) {
                        JSONObject descObj = wImg.optJSONObject("description");
                        String desc = descObj != null ? decodeXmlEntities(descObj.optString("text", "")) : "";
                        JSONObject entry = new JSONObject();
                        entry.put("id", "wiki-" + y + m + d);
                        entry.put("date", y + "-" + m + "-" + d);
                        entry.put("title", !desc.isEmpty() ? clip(desc, 32) : "维基共享资源 · 每日精选");
                        entry.put("subtitle", !desc.isEmpty() ? clip(desc, 60) : "Wikimedia Commons POTD");
                        entry.put("credit", "Wikimedia 每日图片");
                        entry.put("imageUrl", "/api/preview/image?url=" + URLEncoder.encode(rawUrl, "UTF-8"));
                        items.put(entry);
                    }
                }
            } catch (Exception ignored) {
                // ignore malformed Wikimedia JSON
            }
        }

        JSONObject payload = new JSONObject();
        payload.put("updatedAt", formatIsoNowUtc());
        payload.put("items", items);
        return payload.toString();
    }

    private void pushUniqueNews(List<JSONObject> target, Set<String> seen, RssItem item, String tag) {
        String clean = item.title == null ? "" : item.title.trim();
        if (clean.isEmpty() || !seen.add(clean)) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", item.source + "-" + target.size());
            obj.put("title", clean);
            obj.put("summary", item.summary != null ? item.summary : "");
            obj.put("source", item.source);
            obj.put("tag", tag);
            obj.put("timeLabel", formatTimeShort(item.pubDate));
            obj.put("link", item.link != null ? item.link : "");
            target.add(obj);
        } catch (Exception ignored) {
            // ignore
        }
    }

    public static List<JSONObject> interleaveNews(List<JSONObject> combined, int maxTotal) {
        List<JSONObject> qbit = new ArrayList<>();
        List<JSONObject> it = new ArrayList<>();
        List<JSONObject> others = new ArrayList<>();
        for (JSONObject item : combined) {
            String src = item.optString("source", "");
            if ("量子位".equals(src)) qbit.add(item);
            else if ("IT之家".equals(src)) it.add(item);
            else others.add(item);
        }
        List<JSONObject> out = new ArrayList<>();
        int maxLen = Math.max(qbit.size(), Math.max(it.size(), others.size()));
        for (int i = 0; i < maxLen && out.size() < maxTotal; i++) {
            if (i < qbit.size() && out.size() < maxTotal) out.add(qbit.get(i));
            if (i < it.size() && out.size() < maxTotal) out.add(it.get(i));
            if (i < others.size() && out.size() < maxTotal) out.add(others.get(i));
        }
        return out;
    }

    // ---- Pure static parsing & validation helpers (unit tested) ----

    public static boolean isAllowedImageUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URI uri = new URI(rawUrl.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || !"https".equalsIgnoreCase(scheme)) return false;
            if (host == null) return false;
            return ALLOWED_IMAGE_HOSTS.contains(host.toLowerCase(Locale.US));
        } catch (Exception e) {
            return false;
        }
    }

    public static String decodeXmlEntities(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String s = CDATA_PATTERN.matcher(raw).replaceAll("$1");
        s = s.replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&#x27;", "'")
                .replace("&nbsp;", " ");
        s = HTML_TAG_PATTERN.matcher(s).replaceAll("");
        s = MULTI_SPACE_PATTERN.matcher(s).replaceAll(" ").trim();
        return s;
    }

    public static List<RssItem> parseRssItems(String xmlText, String sourceName, int maxItems) {
        if (xmlText == null || xmlText.isEmpty()) return Collections.emptyList();
        List<RssItem> items = new ArrayList<>();
        Matcher itemMatcher = ITEM_PATTERN.matcher(xmlText);
        while (itemMatcher.find() && items.size() < maxItems) {
            String block = itemMatcher.group(1);
            String title = decodeXmlEntities(extractFirstGroup(TITLE_PATTERN, block));
            if (title.isEmpty()) continue;
            String link = decodeXmlEntities(extractFirstGroup(LINK_PATTERN, block));
            String pubDate = decodeXmlEntities(extractFirstGroup(PUBDATE_PATTERN, block));
            String rawDesc = decodeXmlEntities(extractFirstGroup(DESC_PATTERN, block));
            String summary = rawDesc.length() > 96 ? rawDesc.substring(0, 96).trim() + "…" : rawDesc;
            items.add(new RssItem(title, link, pubDate, summary, sourceName));
        }
        return items;
    }

    public static String formatTimeShort(String pubDate) {
        if (pubDate == null || pubDate.trim().isEmpty()) return "今日";
        String trimmed = pubDate.trim();
        String[] formats = new String[]{
                "EEE, dd MMM yyyy HH:mm:ss Z",
                "EEE, dd MMM yyyy HH:mm:ss zzz",
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
                "yyyy-MM-dd'T'HH:mm:ssXXX"
        };
        for (String fmt : formats) {
            try {
                SimpleDateFormat sdf = new SimpleDateFormat(fmt, Locale.US);
                if (fmt.endsWith("'Z'")) {
                    sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                }
                Date parsed = sdf.parse(trimmed);
                if (parsed != null) {
                    SimpleDateFormat out = new SimpleDateFormat("HH:mm", Locale.US);
                    out.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
                    return out.format(parsed);
                }
            } catch (Exception ignored) {
                // try next pattern
            }
        }
        return "今日";
    }

    private static String extractFirstGroup(Pattern p, String text) {
        Matcher m = p.matcher(text);
        return m.find() ? m.group(1) : "";
    }

    private static String clip(String text, int maxLen) {
        if (text == null) return "";
        return text.length() <= maxLen ? text : text.substring(0, maxLen);
    }

    private static String formatIsoNowUtc() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date());
    }

    private String fetchTextSafe(String urlStr, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            conn = openGetConnection(urlStr, timeoutMs);
            conn.setInstanceFollowRedirects(true);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return "";
            byte[] bytes = readBounded(conn.getInputStream(), MAX_FEED_BYTES);
            return bytes != null ? new String(bytes, StandardCharsets.UTF_8) : "";
        } catch (Exception e) {
            return "";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String awaitUntil(Future<String> future, long deadlineMs) {
        long remaining = Math.max(1L, deadlineMs - System.currentTimeMillis());
        try {
            String v = future.get(remaining, TimeUnit.MILLISECONDS);
            return v != null ? v : "";
        } catch (Exception e) {
            future.cancel(true);
            return "";
        }
    }

    private static HttpURLConnection openGetConnection(String urlStr, int timeoutMs) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(timeoutMs);
        conn.setReadTimeout(timeoutMs);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 Neo2CalendarShell/1.0");
        return conn;
    }

    private static byte[] readBounded(InputStream is, int maxBytes) throws IOException {
        if (is == null) return new byte[0];
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = is.read(buf)) != -1) {
            total += n;
            if (total > maxBytes) return null;
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    private static WebResourceResponse jsonResponse(int status, String json, String cacheControl) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", cacheControl);
        return new WebResourceResponse(
                "application/json",
                "utf-8",
                status,
                status == 200 ? "OK" : "Error",
                headers,
                new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8))
        );
    }

    private static WebResourceResponse textResponse(int status, String reason, String body) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(
                "text/plain",
                "utf-8",
                status,
                reason,
                headers,
                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8))
        );
    }

    public void shutdown() {
        executor.shutdownNow();
    }
}
