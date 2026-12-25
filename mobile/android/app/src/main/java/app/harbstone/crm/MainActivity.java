package app.harbstone.crm;

import android.Manifest;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.Map;

/**
 * The Harbstone admin in an app. The screens are the website's own; the phone adds what a browser
 * cannot do: the courier's position with the screen off (PositionService).
 */
public class MainActivity extends ComponentActivity implements PositionService.Listener {
    private static final String HOME = BuildConfig.ORIGIN + "/dashboard";

    private FrameLayout root;
    private View offline;
    private View locked;
    private AppLock lock;
    private WebView web;
    private JavaScriptReplyProxy page;
    private ValueCallback<Uri[]> files;
    private JSONObject waiting;
    private PermissionRequest microphone;

    private final ActivityResultLauncher<Intent> pickFiles = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
        if (files != null) files.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData()));
        files = null;
    });
    private final ActivityResultLauncher<String[]> askPosition = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), this::positionAnswered);
    private final ActivityResultLauncher<String> askMicrophone = registerForActivityResult(new ActivityResultContracts.RequestPermission(), allowed -> {
        if (microphone == null) return;
        if (allowed) microphone.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else microphone.deny();
        microphone = null;
    });
    private final ActivityResultLauncher<String> askNews = registerForActivityResult(new ActivityResultContracts.RequestPermission(), allowed -> tellPush());

    @Override
    protected void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.main);
        root = findViewById(R.id.root);
        offline = findViewById(R.id.offline);
        findViewById(R.id.retry).setOnClickListener(v -> {
            offline.setVisibility(View.GONE);
            if (web.getUrl() == null) web.loadUrl(HOME);
            else web.reload();
        });
        lock = new AppLock(this);
        locked = findViewById(R.id.locked);
        findViewById(R.id.unlock).setOnClickListener(v -> askLock());
        findViewById(R.id.password).setOnClickListener(v -> usePassword());
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (web != null && web.canGoBack() && !isLocked()) web.goBack();
                else moveTaskToBack(true);
            }
        });
        open(state);
        if (state == null) openNews(getIntent());
        if (lock.on()) showLock();
    }

    // ------------------------------------------------------------------ notifications
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openNews(intent);
    }

    /** A pressed notification: its screen, always on our own address. */
    private void openNews(Intent intent) {
        String href = intent.getStringExtra(PushService.HREF);
        if (href == null || !href.startsWith("/")) return;
        String site = intent.getStringExtra(PushService.SITE);
        web.loadUrl(BuildConfig.ORIGIN + "/open?to=" + Uri.encode(href) + "&site=" + Uri.encode(site == null ? "" : site));
    }

    private void tellPush() {
        if (!PushService.built(this)) sendPush("none", null);
        else if (!PushService.allowed(this)) sendPush("blocked", null);
        else FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this, task -> sendPush(task.isSuccessful() ? "ready" : "off", task.isSuccessful() ? task.getResult() : null));
    }

    private void sendPush(String state, String token) {
        if (page == null) return;
        try {
            page.postMessage(new JSONObject().put("type", "push").put("state", state).putOpt("token", token).toString());
        } catch (JSONException | IllegalStateException ignored) {
            // The page is gone.
        }
    }

    // ------------------------------------------------------------------ fingerprint
    private boolean isLocked() {
        return locked.getVisibility() == View.VISIBLE;
    }

    private void showLock() {
        web.setVisibility(View.INVISIBLE);
        locked.setVisibility(View.VISIBLE);
        locked.bringToFront();
        root.post(this::askLock);
    }

    private void hideLock() {
        locked.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
    }

    private void askLock() {
        if (!isLocked()) return;
        // The phone has no screen lock any more: only the password proves who it is.
        if (!lock.available()) usePassword();
        else lock.ask(yes -> {
            if (yes) hideLock();
        });
    }

    /** Signs the account out and goes to the sign-in page. */
    private void usePassword() {
        CookieManager.getInstance().removeAllCookies(done -> {
            CookieManager.getInstance().flush();
            lock.set(false);
            web.loadUrl(HOME);
            hideLock();
        });
    }

    // Both ways need the finger: nobody else can switch it off on an open phone.
    private void setLock(boolean on) {
        if (on == lock.on() || !lock.available()) tellLock();
        else lock.ask(yes -> {
            if (yes) lock.set(on);
            tellLock();
        });
    }

    private void tellLock() {
        if (page == null) return;
        try {
            page.postMessage(new JSONObject().put("type", "lock").put("on", lock.on()).put("available", lock.available()).toString());
        } catch (JSONException | IllegalStateException ignored) {
            // The page is gone.
        }
    }

    private void open(Bundle state) {
        web = new WebView(this);
        root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.page));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " HarbstoneApp/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        // Only our own pages can talk to the app.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "HarbstoneApp", Collections.singleton(BuildConfig.ORIGIN), (view, message, origin, mainFrame, reply) -> {
                if (!mainFrame) return;
                page = reply;
                heard(message.getData());
            });
        }
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new WebChromeClient() {
            // Voice answers. Only the admin's own pages, only the microphone.
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                boolean ours = ours(request.getOrigin());
                String[] wanted = request.getResources();
                if (!ours || wanted.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(wanted[0])) {
                    request.deny();
                } else if (granted(Manifest.permission.RECORD_AUDIO)) {
                    request.grant(wanted);
                } else {
                    if (microphone != null) microphone.deny();
                    microphone = request;
                    askMicrophone.launch(Manifest.permission.RECORD_AUDIO);
                }
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == microphone) microphone = null;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (files != null) files.onReceiveValue(null);
                files = callback;
                try {
                    pickFiles.launch(params.createIntent());
                } catch (ActivityNotFoundException e) {
                    files = null;
                    say(R.string.no_app);
                    return false;
                }
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, type, length) -> download(url, agent, disposition, type));
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    private class Pages extends WebViewClient {
        private boolean failed;

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) return false;
            String path = url.getPath() == null ? "/" : url.getPath();
            boolean admin = ours(url) && !path.startsWith("/site/");
            if (admin) return false;
            // Websites, calls, WhatsApp and navigation open in their own apps.
            outside(url);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            failed = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!failed) offline.setVisibility(View.GONE);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            offline.setVisibility(View.VISIBLE);
            offline.bringToFront();
            if (isLocked()) locked.bringToFront();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The phone took the memory back: a new view instead of a closed app.
            root.removeView(view);
            view.destroy();
            page = null;
            open(null);
            if (isLocked()) web.setVisibility(View.INVISIBLE);
            return true;
        }
    }

    private static boolean ours(Uri url) {
        return BuildConfig.ORIGIN.equals(url.getScheme() + "://" + url.getAuthority());
    }

    private void outside(Uri url) {
        String scheme = url.getScheme() == null ? "" : url.getScheme();
        Intent intent;
        if (scheme.equals("tel")) intent = new Intent(Intent.ACTION_DIAL, url);
        else if (scheme.equals("https") || scheme.equals("http") || scheme.equals("mailto") || scheme.equals("geo") || scheme.equals("sms")) intent = new Intent(Intent.ACTION_VIEW, url);
        else return;
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            say(R.string.no_app);
        }
    }

    private void download(String url, String agent, String disposition, String type) {
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) && !ours(uri)) return;
        DownloadManager.Request request = new DownloadManager.Request(uri);
        request.setMimeType(type);
        request.addRequestHeader("User-Agent", agent);
        // The sign-in goes only to our own server.
        String cookies = CookieManager.getInstance().getCookie(url);
        if (ours(uri) && cookies != null) request.addRequestHeader("Cookie", cookies);
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, disposition, type));
        else request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, disposition, type));
        getSystemService(DownloadManager.class).enqueue(request);
        say(R.string.downloading);
    }

    private void say(int text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    // ------------------------------------------------------------------ what the page asks for
    // {"type":"position-start","id":"<order>","api":"deliveries"|"order-flow"} · position-stop · position-state
    // {"type":"lock-state"} · {"type":"lock-set","on":true} · {"type":"push-state"} · {"type":"push-on"}
    private void heard(String data) {
        try {
            JSONObject ask = new JSONObject(data == null ? "" : data);
            String id = ask.optString("id");
            switch (ask.optString("type")) {
                case "position-start":
                    waiting = ask;
                    if (granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)) positionAnswered(null);
                    else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) askPosition.launch(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS});
                    else askPosition.launch(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION});
                    break;
                case "position-stop":
                    PositionService.stop(this, id);
                    break;
                case "position-state":
                    onPosition(id, PositionService.has(id) ? "on" : "off", PositionService.sentAt(id));
                    break;
                case "push-on":
                    if (PushService.built(this) && !PushService.allowed(this) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) askNews.launch(Manifest.permission.POST_NOTIFICATIONS);
                    else tellPush();
                    break;
                case "push-state":
                    tellPush();
                    break;
                case "lock-state":
                    tellLock();
                    break;
                case "lock-set":
                    setLock(ask.optBoolean("on"));
                    break;
                default:
            }
        } catch (JSONException ignored) {
            // Not ours.
        }
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void positionAnswered(Map<String, Boolean> ignored) {
        if (waiting == null) return;
        String id = waiting.optString("id");
        String api = waiting.optString("api");
        waiting = null;
        if (!granted(Manifest.permission.ACCESS_FINE_LOCATION) && !granted(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            onPosition(id, "blocked", 0);
            return;
        }
        PositionService.start(this, id, api.equals("order-flow") ? "order-flow" : "deliveries", web.getSettings().getUserAgentString());
        onPosition(id, "on", 0);
    }

    @Override
    public void onPosition(String id, String state, long sentAt) {
        runOnUiThread(() -> {
            if (page == null) return;
            try {
                page.postMessage(new JSONObject().put("type", "position").put("id", id).put("state", state).put("at", sentAt).toString());
            } catch (JSONException | IllegalStateException ignored) {
                // The page is gone.
            }
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        PositionService.listener = this;
        // Choosing a photo is not leaving.
        if (files == null && !isLocked() && lock.awayTooLong()) showLock();
    }

    @Override
    protected void onStop() {
        super.onStop();
        lock.left();
        if (PositionService.listener == this) PositionService.listener = null;
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onDestroy() {
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}
