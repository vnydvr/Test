package com.ivan.chess960;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private LinearLayout root;
    private TextView status;
    private ProgressBar progress;
    private Button retry;
    private LocalWebServer server;
    private WebView webView;
    private boolean loading;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        showLoadingScreen();
        startPreparation();
    }

    private void showLoadingScreen() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(28), dp(28), dp(28), dp(28));
        root.setBackgroundColor(Color.rgb(16, 20, 24));

        TextView title = new TextView(this);
        title.setText("CHESS960");
        title.setTextColor(Color.WHITE);
        title.setTextSize(27);
        title.setGravity(Gravity.CENTER);
        title.setLetterSpacing(0.12f);
        root.addView(title, new LinearLayout.LayoutParams(-1, -2));

        TextView subtitle = new TextView(this);
        subtitle.setText("Шахматы Фишера против Stockfish");
        subtitle.setTextColor(Color.rgb(165, 178, 184));
        subtitle.setTextSize(14);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(-1, -2);
        subParams.topMargin = dp(10);
        root.addView(subtitle, subParams);

        status = new TextView(this);
        status.setText("Подготовка движка…");
        status.setTextColor(Color.rgb(224, 232, 235));
        status.setTextSize(14);
        status.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(-1, -2);
        statusParams.topMargin = dp(36);
        root.addView(status, statusParams);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(-1, dp(5));
        progressParams.topMargin = dp(16);
        root.addView(progress, progressParams);

        retry = new Button(this);
        retry.setText("Повторить загрузку");
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(v -> startPreparation());
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(-1, -2);
        retryParams.topMargin = dp(18);
        root.addView(retry, retryParams);

        setContentView(root);
    }

    private void startPreparation() {
        if (loading) return;
        loading = true;
        retry.setVisibility(View.GONE);
        progress.setVisibility(View.VISIBLE);
        status.setText("Устанавливаем встроенный Stockfish 19 Lite…\nИнтернет не требуется.");

        executor.execute(() -> {
            try {
                EngineAssets.ensureInstalled(this, (fileName, downloaded, total) -> runOnUiThread(() -> {
                    if (status != null) {
                        String size = total > 0
                                ? String.format(java.util.Locale.US, "%.1f / %.1f МБ",
                                    downloaded / 1048576.0, total / 1048576.0)
                                : String.format(java.util.Locale.US, "%.1f МБ", downloaded / 1048576.0);
                        status.setText("Подготавливаем Stockfish офлайн…\n" + fileName + " · " + size);
                    }
                }));

                File engineDir = new File(getFilesDir(), "engine");
                server = new LocalWebServer(getAssets(), engineDir);
                int port = server.start();
                runOnUiThread(() -> showGame(port));
            } catch (Exception e) {
                runOnUiThread(() -> {
                    loading = false;
                    progress.setVisibility(View.GONE);
                    retry.setVisibility(View.VISIBLE);
                    status.setText("Не удалось подготовить встроенный Stockfish.\nПопробуй повторить запуск.\n\n" + safeMessage(e));
                });
            }
        });
    }

    private void showGame(int port) {
        loading = false;
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        webView.setBackgroundColor(Color.rgb(16, 20, 24));
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith("http://127.0.0.1:" + port + "/");
            }
        });
        setContentView(webView);
        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    private String safeMessage(Exception e) {
        String message = e.getMessage();
        if (message == null || message.trim().isEmpty()) return e.getClass().getSimpleName();
        return message.length() > 150 ? message.substring(0, 150) : message;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (webView != null) webView.destroy();
        executor.shutdownNow();
        super.onDestroy();
    }
}
