package com.sekurex.app;

import android.Manifest;
import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;
    private static final String PREFS_NAME = "sekurex_native_prefs";
    private static final String KEY_QUEUE_ID = "blind_queue_id";
    private static final String KEY_RELAY_URL = "relay_base_url";
    private static final String DEFAULT_RELAY_URLS = "https://sekurex.onrender.com,https://sekurex-relay-2.onrender.com";
    private static final String NOTIF_CHANNEL_ID = "sekurex_messages";
    private static final int NOTIF_ID = 4201;
    private static final long POLL_INTERVAL_MS = 25000L;

    private final Handler bgHandler = new Handler(Looper.getMainLooper());
    private boolean isInBackground = false;
    private int lastNotifiedCount = 0;

    private final Runnable bgPollRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isInBackground) return;
            checkBlindQueueCountInBackground();
            bgHandler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Let Capacitor 8's built-in SystemBars plugin manage system bar & IME insets.
        getWindow().setStatusBarColor(Color.parseColor("#12161f"));
        getWindow().setNavigationBarColor(Color.parseColor("#12161f"));

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        createNotificationChannel();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView wv = getBridge().getWebView();
            wv.addJavascriptInterface(new BiometricBridge(this), "SekurexBiometric");
            wv.addJavascriptInterface(new NativeFileBridge(this), "SekurexNative");
        }

        requestMediaPermissionsIfNeeded();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){ return !!(window.__sekurexHandleBack && window.__sekurexHandleBack()); })()",
                    result -> {
                        if (!"true".equals(result)) {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                    }
                );
            }
        });
    }

    @Override
    public void onStart() {
        super.onStart();
        isInBackground = false;
        bgHandler.removeCallbacks(bgPollRunnable);
        lastNotifiedCount = 0;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIF_ID);
        } catch (Exception ignored) {}
    }

    @Override
    public void onStop() {
        super.onStop();
        isInBackground = true;
        bgHandler.removeCallbacks(bgPollRunnable);
        bgHandler.postDelayed(bgPollRunnable, 5000L);
    }

    @Override
    public void onDestroy() {
        isInBackground = false;
        bgHandler.removeCallbacks(bgPollRunnable);
        super.onDestroy();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                NOTIF_CHANNEL_ID,
                "Encrypted Messages",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Blind wake-up alerts when new encrypted messages arrive");
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private void checkBlindQueueCountInBackground() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String qid = prefs.getString(KEY_QUEUE_ID, "");
        String rawRelays = prefs.getString(KEY_RELAY_URL, DEFAULT_RELAY_URLS);
        if (qid == null || qid.isEmpty()) return;
        if (rawRelays == null || rawRelays.trim().isEmpty()) {
            rawRelays = DEFAULT_RELAY_URLS;
        }

        final String cleanQid = qid.trim().toLowerCase();
        final List<String> relayList = new ArrayList<>();
        for (String part : rawRelays.split(",")) {
            String trimmed = part.trim().replaceAll("/+$", "");
            if (!trimmed.isEmpty() && !relayList.contains(trimmed)) {
                relayList.add(trimmed);
            }
        }
        // Ensure upgraded clients with only legacy primary URL stored also check Relay #2.
        if (relayList.size() == 1 && "https://sekurex.onrender.com".equals(relayList.get(0))) {
            relayList.add("https://sekurex-relay-2.onrender.com");
        }
        if (relayList.isEmpty()) return;

        new Thread(() -> {
            int totalCount = 0;
            boolean anyReachable = false;
            for (String cleanRelay : relayList) {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(cleanRelay + "/api/v2/blind/count/" + cleanQid);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    if (conn.getResponseCode() == 200) {
                        anyReachable = true;
                        BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                        br.close();
                        JSONObject obj = new JSONObject(sb.toString());
                        totalCount += obj.optInt("count", 0);
                    }
                } catch (Exception ignored) {
                    // Continue checking backup relay(s)
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
            if (!anyReachable) return;
            if (totalCount > 0 && totalCount != lastNotifiedCount && isInBackground) {
                lastNotifiedCount = totalCount;
                showBlindMessageNotification(totalCount);
            } else if (totalCount == 0) {
                lastNotifiedCount = 0;
            }
        }).start();
    }

    private void showBlindMessageNotification(int count) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(this, 0, intent, piFlags);

        String body = count == 1
            ? "New encrypted message"
            : count + " new encrypted messages";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, NOTIF_CHANNEL_ID)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle("SekureX")
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi);

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID, builder.build());
    }

    public class NativeFileBridge {
        private final Context ctx;

        NativeFileBridge(Context ctx) {
            this.ctx = ctx;
        }

        @JavascriptInterface
        public void setBlindQueueId(String queueId, String relayBaseUrl) {
            try {
                SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                prefs.edit()
                    .putString(KEY_QUEUE_ID, queueId == null ? "" : queueId.trim().toLowerCase())
                    .putString(KEY_RELAY_URL, (relayBaseUrl == null || relayBaseUrl.trim().isEmpty()) ? DEFAULT_RELAY_URLS : relayBaseUrl.trim())
                    .apply();
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public String saveTextFile(String filename, String mimeType, String content) {
            try {
                String safeName = (filename == null || filename.trim().isEmpty())
                    ? "sekurex-backup.txt"
                    : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                    ? "text/plain"
                    : mimeType;
                byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver resolver = ctx.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return "ERROR: Could not create file in Downloads.";
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return "ERROR: Could not open output stream.";
                        out.write(bytes);
                        out.flush();
                    }
                    return "OK:Downloads/" + safeName;
                } else {
                    File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = ctx.getFilesDir();
                    if (!dir.exists()) dir.mkdirs();
                    File file = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(file)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return "OK:" + file.getAbsolutePath();
                }
            } catch (Exception e) {
                return "ERROR:" + (e.getMessage() != null ? e.getMessage() : "Save failed");
            }
        }

        @JavascriptInterface
        public String saveBase64File(String filename, String mimeType, String base64Data) {
            try {
                String safeName = (filename == null || filename.trim().isEmpty())
                    ? "sekurex-file"
                    : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                    ? "application/octet-stream"
                    : mimeType;
                String cleanB64 = base64Data == null ? "" : base64Data;
                int commaIdx = cleanB64.indexOf(',');
                if (commaIdx >= 0) cleanB64 = cleanB64.substring(commaIdx + 1);
                byte[] bytes = android.util.Base64.decode(cleanB64, android.util.Base64.DEFAULT);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver resolver = ctx.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "ERROR: Could not create file in Downloads.";
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return "ERROR: Could not open output stream.";
                        out.write(bytes);
                        out.flush();
                    }
                    return "OK:Downloads/" + safeName;
                } else {
                    File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = ctx.getFilesDir();
                    if (!dir.exists()) dir.mkdirs();
                    File file = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(file)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return "OK:" + file.getAbsolutePath();
                }
            } catch (Exception e) {
                return "ERROR:" + (e.getMessage() != null ? e.getMessage() : "Save failed");
            }
        }
    }

    private void dispatchBiometricResult(String callbackId, boolean success, String errorMsg) {
        runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) return;
            String safeId = JSONObject.quote(callbackId == null ? "" : callbackId);
            String safeErr = JSONObject.quote(errorMsg == null ? "" : errorMsg);
            String js = "window.__sekurexBiometricCallback && window.__sekurexBiometricCallback("
                + safeId + ", " + (success ? "true" : "false") + ", " + safeErr + ");";
            webView.evaluateJavascript(js, null);
        });
    }

    public class BiometricBridge {
        private final Context ctx;

        BiometricBridge(Context ctx) {
            this.ctx = ctx;
        }

        @JavascriptInterface
        public boolean isAvailable() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                return false;
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    BiometricManager bm = (BiometricManager) ctx.getSystemService(Context.BIOMETRIC_SERVICE);
                    if (bm == null) return false;
                    int canAuth = bm.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.BIOMETRIC_WEAK
                        | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    );
                    return canAuth == BiometricManager.BIOMETRIC_SUCCESS;
                } else {
                    KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
                    return km != null && km.isDeviceSecure();
                }
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void authenticate(String title, String subtitle, String callbackId) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                dispatchBiometricResult(callbackId, false, "Biometric unlock requires Android 9 or newer.");
                return;
            }
            runOnUiThread(() -> {
                try {
                    Executor executor = ContextCompat.getMainExecutor(ctx);
                    BiometricPrompt.Builder builder = new BiometricPrompt.Builder(ctx)
                        .setTitle(title != null && !title.isEmpty() ? title : "Unlock SekureX")
                        .setSubtitle(subtitle != null && !subtitle.isEmpty() ? subtitle : "Verify your fingerprint to continue");

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG
                            | BiometricManager.Authenticators.BIOMETRIC_WEAK
                            | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                        );
                    } else {
                        builder.setNegativeButton(
                            "Use Password",
                            executor,
                            (DialogInterface dialog, int which) -> dispatchBiometricResult(callbackId, false, "Cancelled")
                        );
                    }

                    BiometricPrompt prompt = builder.build();
                    CancellationSignal signal = new CancellationSignal();
                    prompt.authenticate(
                        signal,
                        executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                dispatchBiometricResult(callbackId, true, "");
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                dispatchBiometricResult(callbackId, false, errString != null ? errString.toString() : "Cancelled");
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Prompt stays open for retry
                            }
                        }
                    );
                } catch (Exception e) {
                    dispatchBiometricResult(callbackId, false, e.getMessage() != null ? e.getMessage() : "Biometric failed");
                }
            });
        }
    }

    private void requestMediaPermissionsIfNeeded() {
        List<String> needed = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), PERMISSION_REQUEST_CODE);
        }
    }
}
