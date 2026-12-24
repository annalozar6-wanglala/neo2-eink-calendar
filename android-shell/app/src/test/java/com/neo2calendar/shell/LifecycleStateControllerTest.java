package com.neo2calendar.shell;

import android.view.WindowManager;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class LifecycleStateControllerTest {

    @Test
    public void backgroundAlwaysOverridesNightAndActive() {
        LifecycleStateController.NightPolicy dimPolicy =
                new LifecycleStateController.NightPolicy("dim", "23:00", "07:00", 0.08f);
        assertEquals(
                LifecycleStateController.RuntimeState.BACKGROUND,
                LifecycleStateController.evaluateState(false, 12 * 60, dimPolicy)
        );
        assertEquals(
                LifecycleStateController.RuntimeState.BACKGROUND,
                LifecycleStateController.evaluateState(false, 23 * 60 + 30, dimPolicy)
        );
    }

    @Test
    public void overnightWindowTransitionsAccurately() {
        LifecycleStateController.NightPolicy dimPolicy =
                new LifecycleStateController.NightPolicy("dim", "23:00", "07:00", 0.08f);

        assertEquals(
                LifecycleStateController.RuntimeState.ACTIVE,
                LifecycleStateController.evaluateState(true, 22 * 60 + 59, dimPolicy)
        );
        assertEquals(
                LifecycleStateController.RuntimeState.NIGHT_DIM,
                LifecycleStateController.evaluateState(true, 23 * 60, dimPolicy)
        );
        assertEquals(
                LifecycleStateController.RuntimeState.NIGHT_DIM,
                LifecycleStateController.evaluateState(true, 2 * 60, dimPolicy)
        );
        assertEquals(
                LifecycleStateController.RuntimeState.ACTIVE,
                LifecycleStateController.evaluateState(true, 7 * 60, dimPolicy)
        );
    }

    @Test
    public void releasePolicyReleasesKeepScreenOn() {
        LifecycleStateController.NightPolicy releasePolicy =
                new LifecycleStateController.NightPolicy("release", "23:00", "07:00", 0.08f);

        LifecycleStateController.RuntimeState night =
                LifecycleStateController.evaluateState(true, 1 * 60, releasePolicy);
        assertEquals(LifecycleStateController.RuntimeState.NIGHT_SLEEP_ALLOWED, night);
        assertFalse(LifecycleStateController.shouldKeepScreenOn(night));
        assertTrue(LifecycleStateController.shouldKeepScreenOn(LifecycleStateController.RuntimeState.ACTIVE));
        assertTrue(LifecycleStateController.shouldKeepScreenOn(LifecycleStateController.RuntimeState.NIGHT_DIM));
    }

    @Test
    public void nightDimClampsRequestedBrightness() {
        LifecycleStateController.NightPolicy dimPolicy =
                new LifecycleStateController.NightPolicy("dim", "23:00", "07:00", 0.10f);

        assertEquals(
                0.10f,
                LifecycleStateController.resolveWindowBrightness(0.8f, LifecycleStateController.RuntimeState.NIGHT_DIM, dimPolicy),
                0.001f
        );
        assertEquals(
                0.04f,
                LifecycleStateController.resolveWindowBrightness(0.04f, LifecycleStateController.RuntimeState.NIGHT_DIM, dimPolicy),
                0.001f
        );
        assertEquals(
                0.8f,
                LifecycleStateController.resolveWindowBrightness(0.8f, LifecycleStateController.RuntimeState.ACTIVE, dimPolicy),
                0.001f
        );
        assertEquals(
                WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE,
                LifecycleStateController.resolveWindowBrightness(
                        WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE,
                        LifecycleStateController.RuntimeState.NIGHT_DIM,
                        dimPolicy),
                0.001f
        );
    }

    @Test
    public void nightPolicyDefaultsToRelease() {
        assertEquals("release", LifecycleStateController.NightPolicy.defaultPolicy().mode);
        assertEquals("release", LifecycleStateController.NightPolicy.fromJson("{}").mode);
        assertEquals("dim", LifecycleStateController.NightPolicy.fromJson("{\"mode\":\"dim\"}").mode);
        assertEquals(
                "release",
                LifecycleStateController.NightPolicy.fromJson("{\"mode\":\"invalid\"}").mode
        );
    }

    @Test
    public void keepScreenOnModeEvaluatesChargingAndState() {
        // daytime: screen stays on while ACTIVE/NIGHT_DIM regardless of charging
        assertTrue(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.ACTIVE, "daytime", false));
        assertTrue(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.NIGHT_DIM, "daytime", false));
        assertFalse(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.BACKGROUND, "daytime", true));

        // charging_only: only keeps screen on when charging (within ACTIVE/NIGHT_DIM)
        assertTrue(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.ACTIVE, "charging_only", true));
        assertFalse(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.ACTIVE, "charging_only", false));
        assertFalse(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.BACKGROUND, "charging_only", true));

        // never: always releases
        assertFalse(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.ACTIVE, "never", true));
        assertFalse(LifecycleStateController.shouldKeepScreenOn(
                LifecycleStateController.RuntimeState.NIGHT_DIM, "never", true));
    }

    @Test
    public void normalizeKeepScreenOnModeFallsBackToDaytime() {
        assertEquals("daytime", LifecycleStateController.normalizeKeepScreenOnMode("daytime"));
        assertEquals("charging_only", LifecycleStateController.normalizeKeepScreenOnMode("charging_only"));
        assertEquals("never", LifecycleStateController.normalizeKeepScreenOnMode("never"));
        assertEquals("daytime", LifecycleStateController.normalizeKeepScreenOnMode("invalid"));
        assertEquals("daytime", LifecycleStateController.normalizeKeepScreenOnMode(null));
    }
}
