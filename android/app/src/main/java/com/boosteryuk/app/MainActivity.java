package com.boosteryuk.app;

import android.graphics.Bitmap;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.net.HttpURLConnection;
import java.net.URL;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;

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

  /** Resolver hop pertama: balas Location 3xx tanpa mengikuti redirect. */
  public static class RedirectResolver {
    @JavascriptInterface
    public String resolveFirstHop(String url) {
      HttpURLConnection conn = null;
      try {
        conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("User-Agent", CHROME_UA);
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null && !cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
        int code = conn.getResponseCode();
        if (code >= 300 && code < 400) {
          String location = conn.getHeaderField("Location");
          if (location != null && !location.isEmpty()) return location;
        }
        return url;
      } catch (Exception e) {
        return url;
      } finally {
        if (conn != null) conn.disconnect();
      }
    }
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
      "function hop(url){" +
      "try{" +
      "var abs=new URL(url,window.location.origin);" +
      "if(abs.origin===window.location.origin&&abs.pathname.indexOf('/auth/google')===0&&window.BoosteryukBridge){" +
      "var loc=window.BoosteryukBridge.resolveFirstHop(abs.href);" +
      "if(loc&&loc!==abs.href){return loc;}" +
      "}" +
      "}catch(e){}" +
      "return null;}" +
      "var L=window.Location.prototype;" +
      "var oa=L.assign,or=L.replace;" +
      "L.assign=function(u){var t=hop(u);if(t){return oa.call(this,t);}return oa.call(this,u);};" +
      "L.replace=function(u){var t=hop(u);if(t){return or.call(this,t);}return or.call(this,u);};" +
      "var hd=Object.getOwnPropertyDescriptor(L,'href');" +
      "if(hd&&hd.set&&hd.get){" +
      "Object.defineProperty(L,'href',{configurable:true,enumerable:hd.enumerable,get:hd.get," +
      "set:function(v){var t=hop(v);hd.set.call(this,t||v);}});}" +
      "window.fetch=function(input,init){" +
      "try{" +
      "var url=typeof input==='string'?input:((input&&input.url)||'');" +
      "var abs=new URL(url,window.location.origin);" +
      "var plugin=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CapacitorHttp;" +
      "if(plugin&&abs.origin===window.location.origin&&abs.pathname.indexOf('/api/')===0){" +
      "init=init||{};" +
      "var body=init.body;" +
      "if(body!=null&&typeof body!=='string'){body=String(body);}" +
      "return plugin.request({url:abs.href,method:String(init.method||'GET').toUpperCase(),headers:headersOf(init),data:body==null?undefined:body}).then(function(r){" +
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
    super.onCreate(savedInstanceState);
  }

  @Override
  public void onStart() {
    super.onStart();
    final WebView webView = getBridge().getWebView();
    if (webView == null) return;

    CookieManager cookieManager = CookieManager.getInstance();
    cookieManager.setAcceptCookie(true);
    cookieManager.setAcceptThirdPartyCookies(webView, true);

    webView.getSettings().setUserAgentString(CHROME_UA);

    /* Jembatan native untuk shim: resolver hop pertama rantai OAuth tanpa
       mengikuti redirect, supaya URL konsent Google bisa dinavigasikan
       langsung (lintas origin) alih-alih mengandalkan passthrough navigasi
       same-origin yang terbukti tidak konsisten di perangkat. */
    webView.addJavascriptInterface(new RedirectResolver(), "BoosteryukBridge");


    getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        /* Patch fetch Capacitor MENGECUALIKAN request same-origin (server URL)
           dari routing native - fetch('/api/...') justru jatuh ke bundle offline
           dan membalas index.html. Shim ini (dieksekusi saat navigasi commit,
           sebelum skrip halaman berjalan) membelokkan fetch same-origin /api/*
           ke plugin CapacitorHttp (HTTP native sungguhan, body POST ikut);
           selebihnya tetap fetch asli. */
        if (url != null && url.startsWith("https://boosteryuk.com")) {
          view.evaluateJavascript(API_SHIM_JS, null);
        }
      }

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
