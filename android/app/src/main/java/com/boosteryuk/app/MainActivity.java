package com.boosteryuk.app;

import android.graphics.Bitmap;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.content.Intent;
import android.net.Uri;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.splashscreen.SplashScreen;
import org.json.JSONTokener;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.InputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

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
 * 3. Login Google dibuka di Chrome Custom Tabs, lalu App Link /auth/finish
 *    mengembalikan pengguna ke WebView dengan proof PKCE dipulihkan.
 */
public class MainActivity extends BridgeActivity {

  private static final String AUTH_PREFS = "boosteryuk_google_auth";
  private static final String AUTH_VERIFIER = "pkce_verifier";
  private String pendingCallbackUrl;
  private String pendingCallbackVerifier;

  private void openGoogleLogin(String returnHost, String challenge, String verifier) {
    if (returnHost == null || !returnHost.matches("[a-z0-9.-]{1,190}") ||
        challenge == null || !challenge.matches("[A-Za-z0-9_-]{43}") ||
        verifier == null || !verifier.matches("[a-f0-9]{64}")) return;
    Uri startUrl = new Uri.Builder()
        .scheme("https").authority("boosteryuk.com")
        .appendPath("api").appendPath("google_auth.php")
        .appendQueryParameter("action", "start")
        .appendQueryParameter("return", returnHost)
        .appendQueryParameter("challenge", challenge)
        .build();
    getSharedPreferences(AUTH_PREFS, MODE_PRIVATE).edit()
        .putString(AUTH_VERIFIER, verifier).commit();
    runOnUiThread(() -> new CustomTabsIntent.Builder().build().launchUrl(this, startUrl));
  }

  private boolean handleGoogleEntry(WebView view, String url) {
    Uri entry = Uri.parse(url);
    if (!"https".equals(entry.getScheme()) || !"boosteryuk.com".equals(entry.getHost()) ||
        !"/auth/google".equals(entry.getPath())) return false;
    String returnHost = entry.getQueryParameter("return");
    String challenge = entry.getQueryParameter("challenge");
    view.evaluateJavascript("sessionStorage.getItem('by_google_login_proof')", value -> {
      try {
        Object decoded = new JSONTokener(value).nextValue();
        String verifier = decoded instanceof String ? (String) decoded : "";
        openGoogleLogin(returnHost, challenge, verifier);
      } catch (Exception ignored) {
        // Jika proof tidak tersedia, jangan mulai alur yang tidak bisa ditukar.
      }
    });
    return true;
  }

  private void handleAppLink(Intent intent) {
    if (intent == null || intent.getData() == null) return;
    Uri uri = intent.getData();
    if (!"https".equals(uri.getScheme()) || !"boosteryuk.com".equals(uri.getHost()) ||
        !"/auth/finish".equals(uri.getPath())) return;
    String token = uri.getQueryParameter("token");
    boolean cancelled = "cancelled".equals(uri.getQueryParameter("error"));
    if (!cancelled && (token == null || !token.matches("[a-f0-9]{64}"))) return;
    String verifier = getSharedPreferences(AUTH_PREFS, MODE_PRIVATE).getString(AUTH_VERIFIER, "");
    if (verifier == null || !verifier.matches("[a-f0-9]{64}")) verifier = "";
    pendingCallbackVerifier = verifier;
    pendingCallbackUrl = "https://boosteryuk.com/auth/finish" +
        (cancelled ? "?error=cancelled" : "?token=" + Uri.encode(token));
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView != null && webView.getProgress() >= 100) loadPendingCallback(webView);
  }

  private void loadPendingCallback(WebView view) {
    if (pendingCallbackUrl == null) return;
    String verifier = pendingCallbackVerifier == null ? "" : pendingCallbackVerifier;
    String callbackUrl = pendingCallbackUrl;
    pendingCallbackUrl = null;
    pendingCallbackVerifier = null;
    getSharedPreferences(AUTH_PREFS, MODE_PRIVATE).edit().remove(AUTH_VERIFIER).apply();
    String script = "sessionStorage.setItem('by_google_login_proof','" + verifier + "');" +
        "window.location.replace('" + callbackUrl + "');";
    view.evaluateJavascript(script, null);
  }

  /* Shim fetch same-origin /api -> CapacitorHttp.request (native, body POST ikut).
     Respon JSON yang sudah diparse native diseretakkan kembali ke string supaya
     response.json() di kode web berperilaku sama seperti di browser. */
  private static final String API_SHIM_JS =
      "(function(){" +
      "if(window.__boosteryukApiShim){return;}" +
      "window.__boosteryukApiShim=true;" +
      "var orig=window.fetch?window.fetch.bind(window):null;" +
      "function headersOf(init){var out={};var h=init&&init.headers;if(!h){return out;}" +
      "if(typeof Headers!=='undefined'&&h instanceof Headers){h.forEach(function(v,k){out[k]=v;});return out;}" +
      "if(Object.prototype.toString.call(h)==='[object Array]'){h.forEach(function(p){out[p[0]]=p[1];});return out;}" +
      "for(var k in h){if(Object.prototype.hasOwnProperty.call(h,k)){out[k]=h[k];}}" +
      "return out;}" +
      "window.fetch=function(input,init){" +
      "try{" +
      "var url=typeof input==='string'?input:((input&&input.url)||'');" +
      "var abs=new URL(url,window.location.origin);" +
      "var plugin=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CapacitorHttp;" +
      "if(plugin&&abs.origin===window.location.origin&&(abs.pathname.indexOf('/api/')===0||abs.pathname==='/app/version.json')){" +
      "init=init||{};" +
      "var body=init.body;" +
      "if(body!=null&&typeof body!=='string'){body=String(body);}" +
      "var method=String(init.method||'GET').toUpperCase();" +
      "var headers=headersOf(init);" +
      "if(method==='POST'&&!Object.keys(headers).some(function(k){return k.toLowerCase()==='origin';})){headers.Origin=window.location.origin;}" +
      "return plugin.request({url:abs.href,method:method,headers:headers,data:body==null?undefined:body}).then(function(r){" +
      "var hs=r.headers||{};" +
      "var data=r.data;" +
      "if(r.status===204){data=null;}" +
      "else if(data!=null&&typeof data!=='string'){data=JSON.stringify(data);}" +
      "else if(data==null){data='';}" +
      "var resp=new Response(data,{status:r.status||200,headers:hs});" +
      "try{Object.defineProperty(resp,'url',{value:r.url||abs.href});}catch(e){}" +
      "return resp;});}" +
      "}catch(e){}" +
      "return orig?orig(input,init):Promise.reject(new Error('fetch tidak tersedia'));" +
      "};" +
      "})();";

  /** UA browser mobile tanpa tanda embedded WebView, dipakai WebView & HTTP native. */
  private static final String CHROME_UA =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

  @Override
  public void onCreate(android.os.Bundle savedInstanceState) {
    /* HTTP native (CapacitorHttp) memakai User-Agent bawaan HttpURLConnection
       ("Dalvik/...") yang mudah ditolak anti-bot hosting/CDN; samakan dengan
       browser mobile supaya /api/perlakuan sama seperti web biasa. */
    System.setProperty("http.agent", CHROME_UA);
    // Pasang tema aplikasi sebelum AppCompatActivity membuat tampilan.
    SplashScreen.installSplashScreen(this);
    super.onCreate(savedInstanceState);
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    handleAppLink(intent);
  }

  /** Hanya endpoint aset publik yang diketahui, tanpa meneruskan parameter lain. */
  static Uri publicAssetProxy(Uri uri) {
    if (uri == null || !"https".equals(uri.getScheme()) || !"boosteryuk.com".equals(uri.getHost()) ||
        (uri.getPort() != -1 && uri.getPort() != 443) || uri.getQueryParameters("asset").size() != 1 || uri.getQueryParameters("v").size() > 1) return null;
    String path = uri.getPath();
    String asset = uri.getQueryParameter("asset");
    String version = uri.getQueryParameter("v");
    if (version != null && !version.matches("[A-Za-z0-9_-]{1,128}")) return null;
    Uri.Builder proxy = new Uri.Builder().scheme("https").authority("app.boosteryuk.com").path(path);
    if ("/api/site_settings.php".equals(path)) {
      if ("slide".equals(asset)) {
        if (uri.getQueryParameters("index").size() != 1 || !uri.getQueryParameter("index").matches("[0-5]")) return null;
        proxy.appendQueryParameter("asset", "slide").appendQueryParameter("index", uri.getQueryParameter("index"));
      } else if ("hero".equals(asset)) {
        proxy.appendQueryParameter("asset", "hero");
      } else return null;
    } else if ("/api/child_panel.php".equals(path) && asset != null && asset.matches("[0-9]+-(logo|hero|poster|slide[0-5])")) {
      proxy.appendQueryParameter("asset", asset);
    } else return null;
    if (version != null) proxy.appendQueryParameter("v", version);
    return proxy.build();
  }

  @Override
  public void onStart() {
    super.onStart();
    // Capacitor menampilkan halaman fallback bila WebView tidak tersedia; pada
    // kondisi tersebut bridge belum dibuat dan tidak boleh langsung dipakai.
    if (getBridge() == null) return;
    final WebView webView = getBridge().getWebView();
    if (webView == null) return;

    CookieManager cookieManager = CookieManager.getInstance();
    cookieManager.setAcceptCookie(true);
    cookieManager.setAcceptThirdPartyCookies(webView, true);

    webView.getSettings().setUserAgentString(CHROME_UA);

    /* Jembatan native dipakai shouldOverrideUrlLoading untuk membaca proof
       PKCE sebelum membuka Custom Tab; proof disimpan sementara agar dapat
       dipulihkan ketika App Link callback kembali ke aplikasi. */
    webView.addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void openGoogleLogin(String returnHost, String challenge, String verifier) {
        MainActivity.this.openGoogleLogin(returnHost, challenge, verifier);
      }
    }, "BoosteryukBridge");


    getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        /* Patch fetch Capacitor MENGECUALIKAN request same-origin (server URL)
           dari routing native - fetch('/api/...') justru jatuh ke bundle offline
           dan membalas index.html. Shim ini (dieksekusi saat navigasi commit,
           sebelum skrip halaman berjalan) membelokkan fetch same-origin /api/*
           dan /app/version.json ke CapacitorHttp (HTTP native sungguhan, body
           POST ikut); selebihnya tetap fetch asli. */
        if (url != null && url.startsWith("https://boosteryuk.com")) {
          view.evaluateJavascript(API_SHIM_JS, null);
        }
      }

      @Override
      public void onPageCommitVisible(WebView view, String url) {
        super.onPageCommitVisible(view, url);
        loadPendingCallback(view);
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        String url = request.getUrl() == null ? "" : request.getUrl().toString();
        return handleGoogleEntry(view, url) || super.shouldOverrideUrlLoading(view, request);
      }

      @Override
      @SuppressWarnings("deprecation")
      public boolean shouldOverrideUrlLoading(WebView view, String url) {
        return handleGoogleEntry(view, url) || super.shouldOverrideUrlLoading(view, url);
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        // Aset lokal selalu diutamakan. Gambar publik dinamis dari endpoint PHP
        // memakai proxy Worker; request API lain dan host asing tidak diubah.
        Uri uri = request.getUrl();
        String path = uri == null ? null : uri.getPath();
        if (!"GET".equals(request.getMethod()) || uri == null || !"https".equals(uri.getScheme()) ||
            !"boosteryuk.com".equals(uri.getHost()) || (uri.getPort() != -1 && uri.getPort() != 443) ||
            path == null || path.contains("..")) return super.shouldInterceptRequest(view, request);

        Uri target = publicAssetProxy(uri);
        if (target == null) {
          if (!path.toLowerCase(Locale.ROOT).matches(".*\\.(png|jpe?g|webp|gif|svg|avif|ico)$")) return super.shouldInterceptRequest(view, request);
          try (InputStream local = getAssets().open("public/" + path.substring(1))) {
            return super.shouldInterceptRequest(view, request);
          } catch (IOException missing) {
            target = uri;
          }
        }
        HttpURLConnection connection = null;
        try {
          connection = (HttpURLConnection) new URL(target.toString()).openConnection();
          connection.setInstanceFollowRedirects(false);
          // Seperti browser, kirim cookie hanya saat mengambil file dari host
          // utama yang sama; jangan teruskan cookie ke proxy atau redirect.
          if (target == uri) {
            String cookie = CookieManager.getInstance().getCookie(uri.toString());
            if (cookie != null && !cookie.isEmpty()) connection.setRequestProperty("Cookie", cookie);
          }
          connection.setConnectTimeout(5000);
          connection.setReadTimeout(10000);
          int status = connection.getResponseCode();
          String mime = connection.getContentType();
          if (status == 200 && mime != null && mime.toLowerCase(Locale.ROOT).startsWith("image/")) {
            final HttpURLConnection active = connection;
            InputStream stream = new FilterInputStream(connection.getInputStream()) {
              @Override public void close() throws IOException { try { super.close(); } finally { active.disconnect(); } }
            };
            return new WebResourceResponse(mime.split(";")[0], null, stream);
          }
        } catch (IOException ignored) { /* offline atau gambar tidak tersedia */ }
        if (connection != null) connection.disconnect();
        return super.shouldInterceptRequest(view, request);
      }
    });
  }
}
