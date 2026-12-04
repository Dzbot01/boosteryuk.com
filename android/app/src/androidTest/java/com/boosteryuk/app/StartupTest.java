package com.boosteryuk.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.net.Uri;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.os.SystemClock;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Arrays;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Uji startup nyata di emulator: Activity, bridge, WebView, dan UI lokal. */
@RunWith(AndroidJUnit4.class)
public class StartupTest {
    @Test
    public void proxyHanyaUntukAsetGambarPublik() {
        assertEquals("https://app.boosteryuk.com/api/site_settings.php?asset=slide&index=2&v=abc123",
            MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=slide&index=2&v=abc123&token=RAHASIA")).toString());
        assertNotNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=hero&v=a1")));
        assertNotNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/child_panel.php?asset=123-slide0&v=abc")));
        assertNotNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=slide&index=3")));
        assertNotNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=slide&index=5")));
        assertNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=slide&index=6")));
        assertNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/site_settings.php?asset=slide&asset=hero&index=0")));
        assertNull(MainActivity.publicAssetProxy(Uri.parse("https://boosteryuk.com/api/push.php?asset=hero")));
        assertNull(MainActivity.publicAssetProxy(Uri.parse("https://example.com/api/site_settings.php?asset=hero")));
        assertNull(MainActivity.publicAssetProxy(Uri.parse("http://boosteryuk.com/api/site_settings.php?asset=hero")));
    }

    @Test
    public void fileUpdateCacheDapatDibacaInstaller() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                assertNotNull("Plugin Filesystem harus terdaftar", activity.getBridge().getPlugin("Filesystem"));
                assertNotNull("Plugin FileOpener harus terdaftar", activity.getBridge().getPlugin("FileOpener"));
                String authority = activity.getPackageName() + ".file.opener.provider";
                PackageManager pm = activity.getPackageManager();
                ProviderInfo provider = pm.resolveContentProvider(authority, PackageManager.GET_META_DATA);
                assertNotNull("Provider plugin harus ada di manifest hasil merge", provider);
                assertFalse("Provider tidak boleh diekspor", provider.exported);
                assertTrue("Provider harus mengizinkan pemberian URI", provider.grantUriPermissions);
                try {
                    String[] permissions = pm.getPackageInfo(activity.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions;
                    assertTrue("Izin instalasi APK harus tercantum", Arrays.asList(permissions).contains("android.permission.REQUEST_INSTALL_PACKAGES"));
                    File file = new File(activity.getCacheDir(), "uji-provider-update.apk");
                    try (FileOutputStream output = new FileOutputStream(file)) { output.write(42); }
                    try {
                        Uri uri = FileProvider.getUriForFile(activity, authority, file);
                        assertEquals("content", uri.getScheme());
                        try (InputStream input = activity.getContentResolver().openInputStream(uri)) {
                            assertNotNull("File cache dapat dibaca melalui provider", input);
                            assertEquals(42, input.read());
                        }
                    } finally { file.delete(); }
                } catch (Exception error) { throw new AssertionError("Pemeriksaan provider update gagal", error); }
            });
        }
    }

    @Test
    public void aplikasiTerbukaDanBisaDilanjutkan() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            CountDownLatch uiSiap = new CountDownLatch(1);
            AtomicReference<String> keadaan = new AtomicReference<>("belum ada respons WebView");
            long batas = SystemClock.elapsedRealtime() + 60000;
            while (uiSiap.getCount() != 0 && SystemClock.elapsedRealtime() < batas) {
                scenario.onActivity(activity -> {
                    assertFalse("Activity tidak boleh langsung selesai", activity.isFinishing());
                    assertNotNull("Bridge Capacitor harus tersedia", activity.getBridge());
                    WebView webView = activity.getBridge().getWebView();
                    assertNotNull("WebView harus tersedia", webView);
                    // Aset pihak ketiga yang lambat tidak boleh menghalangi pemeriksaan UI lokal.
                    webView.evaluateJavascript(
                        "Boolean(location.hostname === 'boosteryuk.com' && window.Capacitor && window.Capacitor.getPlatform() === 'android' && document.getElementById('root') && document.getElementById('root').firstElementChild)",
                        value -> { if ("true".equals(value)) uiSiap.countDown(); }
                    );
                    webView.evaluateJavascript(
                        "JSON.stringify({host:location.hostname,ready:document.readyState,platform:window.Capacitor && window.Capacitor.getPlatform(),modules:'noModule' in document.createElement('script'),root:!!(document.getElementById('root') && document.getElementById('root').firstElementChild)})",
                        keadaan::set
                    );
                });
                uiSiap.await(500, TimeUnit.MILLISECONDS);
            }
            assertTrue("UI lokal harus selesai dimuat tanpa force close; keadaan: " + keadaan.get(), uiSiap.getCount() == 0);
            scenario.moveToState(Lifecycle.State.CREATED);
            scenario.moveToState(Lifecycle.State.RESUMED);
            scenario.onActivity(activity -> {
                assertFalse("Activity harus tetap terbuka setelah dilanjutkan", activity.isFinishing());
                assertNotNull("Bridge harus tetap tersedia setelah dilanjutkan", activity.getBridge());
            });
        }
    }
}
