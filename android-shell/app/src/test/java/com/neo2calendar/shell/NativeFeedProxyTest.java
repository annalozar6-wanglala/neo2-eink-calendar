package com.neo2calendar.shell;

import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class NativeFeedProxyTest {

    @Test
    public void imageProxyAllowlistBlocksUntrustedHostsAndHttp() {
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/editions/2026-12-23/art-1.png"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://fastly.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/editions/2026-12-23/art-1.png"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://openaccess-cdn.clevelandart.org/1982.34/1982.34_web.jpg"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://www.bing.com/th?id=OHR.Test_1920x1080.jpg"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://cn.bing.com/th?id=OHR.Test.jpg"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://s.cn.bing.net/th?id=OHR.Test.jpg"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://th.bing.com/th?id=OHR.Test.jpg"));
        assertTrue(NativeFeedProxy.isAllowedImageUrl("https://upload.wikimedia.org/wikipedia/commons/a/ab/Test.jpg"));
        assertFalse(NativeFeedProxy.isAllowedImageUrl("http://www.bing.com/th?id=1"));
        assertFalse(NativeFeedProxy.isAllowedImageUrl("https://evil.example.com/pic.jpg"));
        assertFalse(NativeFeedProxy.isAllowedImageUrl("file:///etc/passwd"));
    }

    @Test
    public void rssParserExtractsTitleLinkAndCleanSummary() {
        String xml = "<rss><channel>"
                + "<item>"
                + "<title><![CDATA[DeepSeek 发布新一代推理模型 &amp; 开源代码]]></title>"
                + "<link>https://www.qbitai.com/2026/12/test.html</link>"
                + "<pubDate>Wed, 23 Dec 2026 02:30:00 +0000</pubDate>"
                + "<description><![CDATA[<p>这是<b>一段</b>包含 HTML 的摘要测试内容。</p>]]></description>"
                + "</item>"
                + "</channel></rss>";

        List<NativeFeedProxy.RssItem> items = NativeFeedProxy.parseRssItems(xml, "量子位", 5);
        assertEquals(1, items.size());
        assertEquals("DeepSeek 发布新一代推理模型 & 开源代码", items.get(0).title);
        assertEquals("https://www.qbitai.com/2026/12/test.html", items.get(0).link);
        assertEquals("这是一段包含 HTML 的摘要测试内容。", items.get(0).summary);
        assertEquals("10:30", NativeFeedProxy.formatTimeShort(items.get(0).pubDate));
    }

    @Test
    public void interleaveBalancesSources() throws Exception {
        JSONObject q1 = new JSONObject().put("source", "量子位").put("title", "Q1");
        JSONObject q2 = new JSONObject().put("source", "量子位").put("title", "Q2");
        JSONObject i1 = new JSONObject().put("source", "IT之家").put("title", "I1");
        JSONObject h1 = new JSONObject().put("source", "HN").put("title", "H1");

        List<JSONObject> out = NativeFeedProxy.interleaveNews(Arrays.asList(q1, q2, i1, h1), 10);
        assertEquals(4, out.size());
        assertEquals("Q1", out.get(0).getString("title"));
        assertEquals("I1", out.get(1).getString("title"));
        assertEquals("H1", out.get(2).getString("title"));
        assertEquals("Q2", out.get(3).getString("title"));
    }

    @Test
    public void parseDailyEditionManifestRewritesImageUrlAndPreservesQuote() throws Exception {
        String raw = "{"
                + "\"date\":\"2026-12-23\","
                + "\"items\":[{"
                + "  \"id\":\"ai-2026-12-23-1\","
                + "  \"title\":\"冬晴残荷\","
                + "  \"styleId\":\"sumie\","
                + "  \"styleLabel\":\"极简水墨\","
                + "  \"credit\":\"AI 极简水墨 · 武汉冬晴\","
                + "  \"recommendedDither\":\"grayscale16\","
                + "  \"imagePath\":\"editions/2026-12-23/art-1.png\","
                + "  \"quote\":{\"text\":\"冬日江城晴冷，正宜温茶半盏。\",\"author\":\"今日短札\",\"source\":\"武汉 · 冬月十五\"}"
                + "}]"
                + "}";
        org.json.JSONArray parsed = NativeFeedProxy.parseDailyEditionManifest(
                raw,
                "https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/"
        );
        assertEquals(1, parsed.length());
        JSONObject item = parsed.getJSONObject(0);
        assertEquals("冬晴残荷", item.getString("title"));
        assertTrue(item.getBoolean("isAiEdition"));
        assertTrue(item.getString("imageUrl").startsWith("/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net"));
        assertEquals("冬日江城晴冷，正宜温茶半盏。", item.getJSONObject("quote").getString("text"));
        assertTrue(item.getJSONArray("fallbackImageUrls").length() >= 3);
    }

    @Test
    public void buildImageMirrorCandidatesExpandsJsDelivrMirrors() {
        List<String> urls = NativeFeedProxy.buildImageMirrorCandidates(
                "https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/editions/2026-12-23/art-1.jpg"
        );
        assertEquals(3, urls.size());
        assertTrue(urls.get(1).contains("fastly.jsdelivr.net/"));
        assertTrue(urls.get(2).contains("gcore.jsdelivr.net/"));
    }
}
