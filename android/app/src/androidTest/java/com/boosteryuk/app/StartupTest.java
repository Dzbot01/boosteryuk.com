package com.boosteryuk.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.os.SystemClock;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Uji startup nyata di emulator: Activity, bridge, WebView, dan UI lokal. */
@RunWith(AndroidJUnit4.class)
public class StartupTest {
    @Test
    public void aplikasiTerbukaDanBisaDilanjutkan() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            CountDownLatch uiSiap = new CountDownLatch(1);
            long batas = SystemClock.elapsedRealtime() + 60000;
            while (uiSiap.getCount() != 0 && SystemClock.elapsedRealtime() < batas) {
                scenario.onActivity(activity -> {
                    assertFalse("Activity tidak boleh langsung selesai", activity.isFinishing());
                    assertNotNull("Bridge Capacitor harus tersedia", activity.getBridge());
                    WebView webView = activity.getBridge().getWebView();
                    assertNotNull("WebView harus tersedia", webView);
                    if (webView.getProgress() == 100) {
                        webView.evaluateJavascript(
                            "Boolean(location.hostname === 'boosteryuk.com' && window.Capacitor && window.Capacitor.getPlatform() === 'android' && document.getElementById('root') && document.getElementById('root').firstElementChild)",
                            value -> { if ("true".equals(value)) uiSiap.countDown(); }
                        );
                    }
                });
                uiSiap.await(500, TimeUnit.MILLISECONDS);
            }
            assertTrue("UI lokal harus selesai dimuat tanpa force close", uiSiap.getCount() == 0);
            scenario.moveToState(Lifecycle.State.CREATED);
            scenario.moveToState(Lifecycle.State.RESUMED);
            scenario.onActivity(activity -> {
                assertFalse("Activity harus tetap terbuka setelah dilanjutkan", activity.isFinishing());
                assertNotNull("Bridge harus tetap tersedia setelah dilanjutkan", activity.getBridge());
            });
        }
    }
}
