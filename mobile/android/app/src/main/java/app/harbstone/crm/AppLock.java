package app.harbstone.crm;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.SystemClock;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;

/**
 * Fingerprint, face or the phone's own screen lock before the admin is shown. The account stays signed in
 * underneath, so nothing about the finger or the password is kept here: the phone only answers yes or no.
 */
final class AppLock {
    /** A short look at another app does not ask again. */
    private static final long AWAY_MS = 60_000;

    interface Answer {
        void heard(boolean yes);
    }

    private final ComponentActivity activity;
    private final KeyguardManager keyguard;
    private final SharedPreferences saved;
    private final ActivityResultLauncher<Intent> oldPrompt;
    private Answer waiting;
    private long leftAt;

    AppLock(ComponentActivity activity) {
        this.activity = activity;
        keyguard = activity.getSystemService(KeyguardManager.class);
        saved = activity.getSharedPreferences("lock", Context.MODE_PRIVATE);
        oldPrompt = activity.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> answered(result.getResultCode() == android.app.Activity.RESULT_OK));
        hideInRecents();
    }

    boolean on() {
        return saved.getBoolean("on", false);
    }

    void set(boolean on) {
        saved.edit().putBoolean("on", on).apply();
        hideInRecents();
    }

    /** The phone has a fingerprint, a face or at least a code. */
    boolean available() {
        return keyguard.isDeviceSecure();
    }

    void left() {
        leftAt = SystemClock.elapsedRealtime();
    }

    boolean awayTooLong() {
        return on() && leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > AWAY_MS;
    }

    void ask(Answer answer) {
        if (waiting != null) return;
        waiting = answer;
        String title = activity.getString(R.string.lock_title);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            askOldPhone(title);
            return;
        }
        BiometricPrompt.Builder prompt = new BiometricPrompt.Builder(activity).setTitle(title);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) prompt.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        else allowCode(prompt);
        prompt.build().authenticate(new CancellationSignal(), activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                answered(true);
            }

            @Override
            public void onAuthenticationError(int code, CharSequence text) {
                answered(false);
            }
        });
    }

    @SuppressWarnings("deprecation") // The only way on Android 10.
    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    private static void allowCode(BiometricPrompt.Builder prompt) {
        prompt.setDeviceCredentialAllowed(true);
    }

    @SuppressWarnings("deprecation") // Android 8 and 9: the system's own screen, finger or code.
    private void askOldPhone(String title) {
        Intent intent = keyguard.createConfirmDeviceCredentialIntent(title, null);
        if (intent == null) answered(false);
        else oldPrompt.launch(intent);
    }

    private void answered(boolean yes) {
        Answer answer = waiting;
        waiting = null;
        if (answer != null && !activity.isDestroyed()) answer.heard(yes);
    }

    /** No picture of the screens in the list of open apps. */
    private void hideInRecents() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(!on());
    }
}
