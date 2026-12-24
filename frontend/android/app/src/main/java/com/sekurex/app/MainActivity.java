package com.sekurex.app;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Let Capacitor 8's built-in SystemBars plugin manage system bar & IME insets.
        // Do NOT add a second ViewCompat.setOnApplyWindowInsetsListener with ime() padding here,
        // because that doubles the keyboard height and creates a black gap above the keyboard.
        getWindow().setStatusBarColor(Color.parseColor("#12161f"));
        getWindow().setNavigationBarColor(Color.parseColor("#12161f"));

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        // Attach native Android BiometricPrompt bridge (zero external dependencies)
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new BiometricBridge(this), "SekurexBiometric");
        }

        requestMediaPermissionsIfNeeded();

        // Route Android swipe-back gesture & back button into the web UI first
        // (closes open drawers/modals or returns from chat to chat list before exiting app).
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
