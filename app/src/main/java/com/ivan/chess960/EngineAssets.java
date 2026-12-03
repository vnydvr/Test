package com.ivan.chess960;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;

/** Installs the engine bundled inside the APK. No network access is required. */
final class EngineAssets {
    static final String VERSION = "19.0.1";
    static final String JS = "stockfish-19-lite-single.js";
    static final String WASM = "stockfish-19-lite-single.wasm";
    private static final String JS_SHA256 = "ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a";
    private static final String WASM_SHA256 = "ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de";

    static void ensureInstalled(Context context, ProgressListener listener) throws Exception {
        File dir = new File(context.getFilesDir(), "engine");
        if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("Не удалось создать каталог движка");
        installOne(context, dir, JS, JS_SHA256, listener);
        installOne(context, dir, WASM, WASM_SHA256, listener);
    }

    private static void installOne(Context context, File dir, String name, String expectedHash,
                                   ProgressListener listener) throws Exception {
        File target = new File(dir, name);
        if (target.isFile() && target.length() > 1024 && sha256(target).equals(expectedHash)) return;

        File temp = new File(dir, name + ".tmp");
        try (InputStream input = new BufferedInputStream(context.getAssets().open("engine/" + name));
             FileOutputStream output = new FileOutputStream(temp)) {
            byte[] buffer = new byte[32 * 1024];
            int read;
            long copied = 0;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                copied += read;
                if (listener != null) listener.onProgress(name, copied, -1);
            }
            output.flush();
        }
        if (temp.length() < 1024 || !sha256(temp).equals(expectedHash)) {
            temp.delete();
            throw new IllegalStateException("Встроенный файл Stockfish повреждён: " + name);
        }
        if (target.exists() && !target.delete()) throw new IllegalStateException("Не удалось обновить " + name);
        if (!temp.renameTo(target)) throw new IllegalStateException("Не удалось установить " + name);
    }

    interface ProgressListener {
        void onProgress(String fileName, long downloaded, long total);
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
