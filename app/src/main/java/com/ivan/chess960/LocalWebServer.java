package com.ivan.chess960;

import android.content.res.AssetManager;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

final class LocalWebServer {
    private final AssetManager assets;
    private final File engineDir;
    private ServerSocket serverSocket;
    private volatile boolean running;

    LocalWebServer(AssetManager assets, File engineDir) {
        this.assets = assets;
        this.engineDir = engineDir;
    }

    int start() throws IOException {
        serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
        running = true;
        Thread thread = new Thread(this::acceptLoop, "chess960-local-http");
        thread.setDaemon(true);
        thread.start();
        return serverSocket.getLocalPort();
    }

    private void acceptLoop() {
        while (running) {
            try {
                Socket socket = serverSocket.accept();
                Thread client = new Thread(() -> handle(socket), "chess960-http-client");
                client.setDaemon(true);
                client.start();
            } catch (IOException e) {
                if (running) e.printStackTrace();
            }
        }
    }

    private void handle(Socket socket) {
        try (Socket client = socket) {
            client.setSoTimeout(10000);
            BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
            String request = reader.readLine();
            if (request == null || request.isEmpty()) return;
            String[] parts = request.split(" ");
            if (parts.length < 2 || !(parts[0].equals("GET") || parts[0].equals("HEAD"))) {
                writeError(client.getOutputStream(), 405, "Method Not Allowed");
                return;
            }
            String rawPath = parts[1].split("\\?", 2)[0];
            String path = URLDecoder.decode(rawPath, StandardCharsets.UTF_8.name());
            if (path.equals("/")) path = "/index.html";
            if (path.contains("..") || path.contains("\\")) {
                writeError(client.getOutputStream(), 400, "Bad Request");
                return;
            }

            File engineFile = new File(engineDir, path.startsWith("/") ? path.substring(1) : path);
            if ((path.equals("/" + EngineAssets.JS) || path.equals("/" + EngineAssets.WASM)) && engineFile.isFile()) {
                serveFile(client.getOutputStream(), engineFile, mime(path), parts[0].equals("HEAD"));
                return;
            }

            String assetPath = "www" + path;
            try (InputStream input = assets.open(assetPath)) {
                byte[] bytes = readAll(input);
                serveBytes(client.getOutputStream(), bytes, mime(path), parts[0].equals("HEAD"));
            } catch (IOException notFound) {
                writeError(client.getOutputStream(), 404, "Not Found");
            }
        } catch (Exception ignored) {
            // Client may close a WebView request while navigating or shutting down.
        }
    }

    private static byte[] readAll(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = input.read(buffer)) != -1) out.write(buffer, 0, read);
        return out.toByteArray();
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html; charset=utf-8";
        if (path.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (path.endsWith(".css")) return "text/css; charset=utf-8";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".json")) return "application/json; charset=utf-8";
        return "application/octet-stream";
    }

    private static void serveFile(OutputStream output, File file, String mime, boolean head) throws IOException {
        String headers = "HTTP/1.1 200 OK\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + file.length() + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Connection: close\r\n\r\n";
        output.write(headers.getBytes(StandardCharsets.US_ASCII));
        if (!head) {
            try (InputStream input = new FileInputStream(file)) {
                byte[] buffer = new byte[32 * 1024];
                int read;
                while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            }
        }
        output.flush();
    }

    private static void serveBytes(OutputStream output, byte[] bytes, String mime, boolean head) throws IOException {
        String headers = "HTTP/1.1 200 OK\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + bytes.length + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Connection: close\r\n\r\n";
        output.write(headers.getBytes(StandardCharsets.US_ASCII));
        if (!head) output.write(bytes);
        output.flush();
    }

    private static void writeError(OutputStream output, int code, String message) throws IOException {
        byte[] body = message.getBytes(StandardCharsets.UTF_8);
        String headers = "HTTP/1.1 " + code + " " + message + "\r\n" +
                "Content-Type: text/plain; charset=utf-8\r\n" +
                "Content-Length: " + body.length + "\r\n" +
                "Connection: close\r\n\r\n";
        output.write(headers.getBytes(StandardCharsets.US_ASCII));
        output.write(body);
        output.flush();
    }

    void stop() {
        running = false;
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (IOException ignored) {}
        }
    }
}
