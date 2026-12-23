package com.neo2calendar.shell;

import org.junit.Test;

import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class BackendSecurityTest {

    @Test
    public void onlyHttpsBaseUrlsAreAccepted() {
        assertEquals("https://nas.example.com", SecureCredentialStore.normalizeHttpsBaseUrl("https://nas.example.com/"));
        assertEquals("https://nas.example.com:8443/cal", SecureCredentialStore.normalizeHttpsBaseUrl("https://NAS.Example.com:8443/cal/"));
        assertNull(SecureCredentialStore.normalizeHttpsBaseUrl("http://192.168.1.10:8080"));
        assertNull(SecureCredentialStore.normalizeHttpsBaseUrl("https://user:pass@nas.example.com"));
        assertNull(SecureCredentialStore.normalizeHttpsBaseUrl("https://nas.example.com/a/../b"));
    }

    @Test
    public void originExtractionDistinguishesHostAndPort() {
        assertEquals("https://nas.example.com", SecureCredentialStore.extractOrigin("https://nas.example.com/cal"));
        assertEquals("https://nas.example.com:8443", SecureCredentialStore.extractOrigin("https://nas.example.com:8443/cal"));
    }

    @Test
    public void apiPathAndHeaderAllowlistEnforced() {
        assertTrue(BackendProxyClient.isValidApiPath("/api/v1/dashboard?from=2026-12-01&to=2026-12-31"));
        assertFalse(BackendProxyClient.isValidApiPath("/api/v2/admin"));
        assertFalse(BackendProxyClient.isValidApiPath("/api/v1/../secret"));
        assertFalse(BackendProxyClient.isValidApiPath("https://evil.example/api/v1/todos"));

        Map<String, String> headers = BackendProxyClient.filterAllowedHeaders(
                "{\"Authorization\":\"Bearer forged\",\"If-Match\":\"\\\"3\\\"\",\"X-Operation-Id\":\"op-1\",\"X-Evil\":\"1\"}"
        );
        assertFalse(headers.containsKey("Authorization"));
        assertFalse(headers.containsKey("X-Evil"));
        assertEquals("\"3\"", headers.get("If-Match"));
        assertEquals("op-1", headers.get("X-Operation-Id"));
    }

    @Test
    public void onlyApprovedImageMimesAllowed() {
        assertTrue(BackendProxyClient.isAllowedImageMime("image/png"));
        assertTrue(BackendProxyClient.isAllowedImageMime("image/jpeg"));
        assertTrue(BackendProxyClient.isAllowedImageMime("image/webp"));
        assertFalse(BackendProxyClient.isAllowedImageMime("image/svg+xml"));
        assertFalse(BackendProxyClient.isAllowedImageMime("text/html"));
    }
}
