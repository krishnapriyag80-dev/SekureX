package com.sekurex.app;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Let Capacitor 8's built-in SystemBars plugin manage system bar & IME insets.
        // CSS reads --safe-area-inset-top / --safe-area-inset-bottom so the header stays
        // below the clock & battery AND there is zero double keyboard gap.
        getWindow().setStatusBarColor(Color.parseColor("#12161f"));
        getWindow().setNavigationBarColor(Color.parseColor("#12161f"));

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        // Attach native bridges (BiometricPrompt + Downloads file saver, zero external deps)
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView wv = getBridge().getWebView();
            wv.addJavascriptInterface(new BiometricBridge(this), "SekurexBiometric");
            wv.addJavascriptInterface(new NativeFileBridge(this), "SekurexNative");
        }

        requestMediaPermissionsIfNeeded();

        // Route Android swipe-back gesture & back button into the web UI first.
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

    public class NativeFileBridge {
        private final Context ctx;

        NativeFileBridge(Context ctx) {
            this.ctx = ctx;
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
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), PERMISSION_REQUEST_CODE);
        }
    }
}
