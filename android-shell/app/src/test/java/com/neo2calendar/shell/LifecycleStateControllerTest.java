package com.neo2calendar.shell;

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
    }
}
