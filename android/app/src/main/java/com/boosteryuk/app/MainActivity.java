package com.boosteryuk.app;

import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

/**
 * Shell native Boosteryuk. Selain BridgeActivity bawaan, kelas ini memasang
 * tiga penyesuaian WebView yang dibutuhkan alur login Google TANPA menyentuh
 * satu baris pun kode web (src/, php-api/, worker/):
 *
 * 1. Cookie (termasuk pihak ketiga) diaktifkan agar sesi accounts.google.com
 *    dan cookie boosteryuk.com bertahan selama rantai OAuth di WebView.
 * 2. Token "; wv" dibuang dari User-Agent: Google menolak OAuth dari embedded
 *    WebView (error disallowed_useragent) berdasarkan tanda itu.
 * 3. Navigasi ke /auth/google* (endpoint server yang memulai OAuth) diteruskan
 *    ke jaringan, bukan dilayani aset bundle offline; rute lain (/auth/finish
 *    dst.) tetap dilayani bundle seperti semula.
 */
public class MainActivity extends BridgeActivity {

  @Override
  public void onStart() {
    super.onStart();
    final WebView webView = getBridge().getWebView();
    if (webView == null) return;

    CookieManager cookieManager = CookieManager.getInstance();
    cookieManager.setAcceptCookie(true);
    cookieManager.setAcceptThirdPartyCookies(webView, true);

    WebSettings settings = webView.getSettings();
    String ua = settings.getUserAgentString();
    if (ua != null && ua.contains("; wv")) {
      settings.setUserAgentString(ua.replace("; wv", ""));
    }

    getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl() == null ? null : request.getUrl().getPath();
        if (path != null && path.startsWith("/auth/google")) {
          // Biarkan WebView memuat endpoint OAuth dari server hidup.
          return null;
        }
        return super.shouldInterceptRequest(view, request);
      }
    });
  }
}
