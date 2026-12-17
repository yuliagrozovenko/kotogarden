package ru.yuliagrozovenko.kotogarden;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class GardenActivity extends Activity {
    private static final String START = "https://appassets.androidplatform.net/index.html";
    private FrameLayout frame;
    private WebView game;
    private boolean background;
    private boolean backPending;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(27, 58, 52));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        if (WebView.getCurrentWebViewPackage() == null) {
            errorScreen();
            return;
        }
        game = new WebView(this);
        frame.addView(game);
        WebSettings settings = game.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportZoom(false);
        CookieManager.getInstance().setAcceptCookie(false);
        game.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        game.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            // Упакована единственная страница. Разрешения INTERNET нет; все прочие URL запрещены.
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && "GET".equals(request.getMethod())
                        && START.equals(request.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html"));
                    } catch (IOException missing) {
                        runOnUiThread(() -> errorScreen());
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (background && game == view) syncAudio();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame() && view == game) errorScreen();
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == game) errorScreen();
                return true;
            }
        });
        game.loadUrl(START);
    }

    private void errorScreen() {
        if (isFinishing() || isDestroyed()) return;
        destroyGame();
        Button retry = new Button(this);
        retry.setText("Не удалось запустить «Котосад». Проверьте Android System WebView. Повторить");
        retry.setOnClickListener(v -> recreate());
        frame.addView(retry, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
    }
    // WebView отвечает асинхронно: второй Back до ответа не должен сразу закрыть игру.
    private void back() {
        if (background || backPending) return;
        if (game == null) {
            finish();
            return;
        }
        backPending = true;
        game.evaluateJavascript("window.kotoAndroid && window.kotoAndroid.back()", result -> {
            backPending = false;
            if (!background && !isDestroyed() && !"true".equals(result)) finish();
        });
    }
    @Override public void onBackPressed() {
        back();
    }
    private void syncAudio() {
        game.evaluateJavascript("window.kotoAndroid && window.kotoAndroid.pause(" + background + ")", null);
    }
    @Override protected void onPause() {
        background = true;
        if (game != null) {
            syncAudio();
            game.onPause();
        }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        background = false;
        if (game != null) {
            game.onResume();
            syncAudio();
        }
    }
    private void destroyGame() {
        if (game == null) return;
        frame.removeView(game);
        game.destroy();
        game = null;
    }
    @Override protected void onDestroy() {
        destroyGame();
        super.onDestroy();
    }
}
