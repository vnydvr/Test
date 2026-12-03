package com.ivan.chess960;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.net.HttpURLConnection;
import java.net.URL;

final class EngineAssets {
    static final String VERSION = "19.0.1";
    static final String JS = "stockfish-19-lite-single.js";
    static final String WASM = "stockfish-19-lite-single.wasm";
    private static final String JS_SHA256 = "ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a";
    private static final String WASM_SHA256 = "ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de";

    interface ProgressListener {
        void onProgress(String fileName, long downloaded, long total);
    }

    static void ensureDownloaded(Context context, ProgressListener listener) throws Exception {
        File dir = new File(context.getFilesDir(), "engine");
        if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("Не удалось создать каталог движка");
        downloadIfNeeded(dir, JS, listener);
        downloadIfNeeded(dir, WASM, listener);
    }

    private static void downloadIfNeeded(File dir, String name, ProgressListener listener) throws Exception {
        File target = new File(dir, name);
        String expectedHash = name.equals(JS) ? JS_SHA256 : WASM_SHA256;
        if (target.exists() && target.length() > 1024 && sha256(target).equals(expectedHash)) return;

        File temp = new File(dir, name + ".download");
        URL url = new URL("https://cdn.jsdelivr.net/npm/stockfish@" + VERSION + "/bin/" + name);
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(45000);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("User-Agent", "Chess960-Android/1.0");
        try {
            int code = connection.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) {
                throw new IllegalStateException("Сервер Stockfish вернул HTTP " + code + " для " + name);
            }
            long total = connection.getContentLength();
            long downloaded = 0;
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream output = new FileOutputStream(temp)) {
                byte[] buffer = new byte[32 * 1024];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    output.write(buffer, 0, read);
                    downloaded += read;
                    if (listener != null) listener.onProgress(name, downloaded, total);
                }
                output.flush();
            }
            if (temp.length() < 1024) throw new IllegalStateException("Файл движка получен не полностью: " + name);
            String actualHash = sha256(temp);
            if (!actualHash.equals(expectedHash)) throw new IllegalStateException("Контрольная сумма Stockfish не совпала: " + name);
            if (target.exists() && !target.delete()) throw new IllegalStateException("Не удалось обновить " + name);
            if (!temp.renameTo(target)) throw new IllegalStateException("Не удалось сохранить " + name);
        } finally {
            connection.disconnect();
            if (temp.exists()) temp.delete();
        }
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new BufferedInputStream(new java.io.FileInputStream(file))) {
            byte[] buffer = new byte[32 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        StringBuilder out = new StringBuilder();
        for (byte value : digest.digest()) out.append(String.format(java.util.Locale.US, "%02x", value & 0xff));
        return out.toString();
    }

    private EngineAssets() {}
}
