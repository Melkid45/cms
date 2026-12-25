package app.harbstone.crm;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * News from the server (admin: lib/builder/push.ts): new messages, enquiries, orders. The phone is
 * known to the server only after "Turn on notifications" on the screen "Phone app".
 */
public class PushService extends FirebaseMessagingService {
    static final String HREF = "href";
    static final String SITE = "site";
    private static final String CHANNEL = "news";

    /** Without the Firebase values the app is built without notifications (app/build.gradle). */
    static boolean built(Context context) {
        return !FirebaseApp.getApps(context).isEmpty();
    }

    static boolean allowed(Context context) {
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
            && (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        if (!allowed(this)) return;
        Map<String, String> data = message.getData();
        String title = data.get("title");
        if (title == null || title.isEmpty()) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.news_channel), NotificationManager.IMPORTANCE_HIGH));
        String tag = data.get("tag");
        if (tag == null || tag.isEmpty()) tag = String.valueOf(message.getMessageId());
        Intent open = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(HREF, data.get("href"))
            .putExtra(SITE, data.get("siteId"));
        PendingIntent press = PendingIntent.getActivity(this, tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String text = data.get("text");
        // A newer message with the same tag replaces the older one.
        manager.notify(tag, 2, new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_news)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(press)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build());
    }
}
