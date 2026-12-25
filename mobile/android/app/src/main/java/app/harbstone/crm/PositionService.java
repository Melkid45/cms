package app.harbstone.crm;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.webkit.CookieManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sends the courier's position for the orders on the way, also with the screen off. A notification
 * is on the phone all the time it works. The server ends it: once an order is handed over it answers
 * 409, and without orders the service stops.
 */
public class PositionService extends Service implements LocationListener {
    interface Listener {
        void onPosition(String id, String state, long sentAt);
    }

    static volatile Listener listener;
    private static final Map<String, String> orders = new ConcurrentHashMap<>();
    private static final Map<String, Long> sent = new ConcurrentHashMap<>();
    private static volatile String agent = "";

    private static final String STOP = "stop";
    private static final String CHANNEL = "position";
    private static final long EVERY = 30_000;
    // No answer that settles it for this long (signed out, no network): the phone does not search for ever.
    private static final long GIVE_UP = 2 * 60 * 60_000;

    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private LocationManager places;
    private volatile long tried;
    private volatile long heardFrom;

    static void start(Context context, String id, String api, String userAgent) {
        if (id.isEmpty()) return;
        orders.put(id, api);
        agent = userAgent;
        ContextCompat.startForegroundService(context, new Intent(context, PositionService.class));
    }

    static void stop(Context context, String id) {
        drop(id, "off");
        if (orders.isEmpty()) context.stopService(new Intent(context, PositionService.class));
    }

    static boolean has(String id) {
        return orders.containsKey(id);
    }

    static long sentAt(String id) {
        Long at = sent.get(id);
        return at == null ? 0 : at;
    }

    private static void drop(String id, String state) {
        if (orders.remove(id) == null) return;
        sent.remove(id);
        tell(id, state, 0);
    }

    private static void tell(String id, String state, long at) {
        Listener now = listener;
        if (now != null) now.onPosition(id, state, at);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        places = getSystemService(LocationManager.class);
        heardFrom = System.currentTimeMillis();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            end();
            return START_NOT_STICKY;
        }
        ServiceCompat.startForeground(this, 1, notification(), Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        if (orders.isEmpty()) end();
        else listen();
        return START_NOT_STICKY;
    }

    private Notification notification() {
        NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.position_channel), NotificationManager.IMPORTANCE_LOW);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent off = PendingIntent.getService(this, 1, new Intent(this, PositionService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_van)
            .setContentTitle(getString(R.string.position_title))
            .setContentText(getString(R.string.position_text))
            .setContentIntent(open)
            .addAction(0, getString(R.string.position_stop), off)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    private void listen() {
        boolean fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!fine && !coarse) {
            end();
            return;
        }
        places.removeUpdates(this);
        tried = 0;
        // The combined source of newer phones is enough by itself; older ones use both.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && places.hasProvider(LocationManager.FUSED_PROVIDER)) {
            ask(LocationManager.FUSED_PROVIDER);
        } else {
            if (fine) ask(LocationManager.GPS_PROVIDER);
            ask(LocationManager.NETWORK_PROVIDER);
        }
    }

    private void ask(String provider) {
        try {
            if (!places.getAllProviders().contains(provider)) return;
            Location last = places.getLastKnownLocation(provider);
            if (last != null && System.currentTimeMillis() - last.getTime() < 120_000) onLocationChanged(last);
            // The usual request saves power and may never switch the GPS on.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                LocationRequest exact = new LocationRequest.Builder(EVERY).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build();
                places.requestLocationUpdates(provider, exact, ContextCompat.getMainExecutor(this), this);
            } else {
                places.requestLocationUpdates(provider, EVERY, 0, this, Looper.getMainLooper());
            }
        } catch (SecurityException e) {
            end();
        }
    }

    @Override
    public void onLocationChanged(Location at) {
        long now = System.currentTimeMillis();
        if (now - tried < EVERY - 5_000 || network.isShutdown()) return;
        tried = now;
        double lat = at.getLatitude();
        double lon = at.getLongitude();
        network.execute(() -> {
            for (Map.Entry<String, String> order : orders.entrySet()) send(order.getKey(), order.getValue(), lat, lon);
            if (System.currentTimeMillis() - heardFrom > GIVE_UP) orders.keySet().forEach(id -> drop(id, "off"));
            if (orders.isEmpty()) ContextCompat.getMainExecutor(this).execute(this::end);
        });
    }

    private void send(String id, String api, double lat, double lon) {
        String origin = BuildConfig.ORIGIN;
        HttpURLConnection call = null;
        try {
            byte[] body = new JSONObject().put("action", "position").put("id", id).put("lat", lat).put("lon", lon).toString().getBytes(StandardCharsets.UTF_8);
            call = (HttpURLConnection) new URL(origin + "/api/builder/" + api).openConnection();
            call.setRequestMethod("POST");
            call.setConnectTimeout(15_000);
            call.setReadTimeout(15_000);
            call.setInstanceFollowRedirects(false);
            call.setDoOutput(true);
            call.setRequestProperty("Content-Type", "application/json");
            call.setRequestProperty("Origin", origin);
            call.setRequestProperty("User-Agent", agent);
            String cookies = CookieManager.getInstance().getCookie(origin);
            if (cookies != null) call.setRequestProperty("Cookie", cookies);
            call.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = call.getOutputStream()) {
                out.write(body);
            }
            int code = call.getResponseCode();
            if (code == 200) {
                heardFrom = System.currentTimeMillis();
                sent.put(id, heardFrom);
                tell(id, "sent", heardFrom);
            } else if (code == 401 || code == 403 || code == 404 || code == 409) {
                // Handed over, taken by somebody else, or signed out.
                drop(id, "off");
            }
        } catch (IOException | JSONException e) {
            // No network: the next position goes again.
        } finally {
            if (call != null) call.disconnect();
        }
    }

    private void end() {
        orders.keySet().forEach(id -> drop(id, "off"));
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    // The app was swiped away: the position goes on, the notification switches it off.
    @Override
    public void onDestroy() {
        places.removeUpdates(this);
        network.shutdownNow();
        super.onDestroy();
    }

    // Needed by older phones, where these have no default body.
    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
