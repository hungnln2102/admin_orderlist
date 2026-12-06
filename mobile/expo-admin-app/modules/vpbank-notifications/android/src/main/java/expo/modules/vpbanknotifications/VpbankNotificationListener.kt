package expo.modules.vpbanknotifications

import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest

class VpbankNotificationListener : NotificationListenerService() {
  override fun onListenerConnected() {
    super.onListenerConnected()
    VpbankSyncWorker.enqueue(this)
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (sbn.packageName != VPBANK_PACKAGE) return
    if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

    val extras = sbn.notification.extras
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
    val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
    val sample = VpbankStore.capture(this) {
      VpbankSample(
        receivedAt = sbn.postTime,
        title = title,
        text = text,
        bigText = bigText,
        textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.map { it.toString() }
      )
    }
    if (sample != null) {
      VpbankNotificationsModule.activeModule?.sendEvent("onSample", sample.toMap())
    }

    val body = bigText?.takeIf { it.isNotBlank() } ?: text ?: return
    val transaction = VpbankParser.parse(title.orEmpty(), body, sbn.postTime) ?: return
    val identity = "${sbn.key}\u0000${sbn.notification.`when`}\u0000" +
      (if (transaction.instrumentKind == "CARD") "CARD\u0000" else "") +
      "${transaction.accountMask.orEmpty()}\u0000${transaction.direction}\u0000" +
      "${transaction.amount}\u0000${transaction.balance}\u0000${transaction.content.orEmpty()}"
    val fingerprint = MessageDigest.getInstance("SHA-256")
      .digest(identity.toByteArray(Charsets.UTF_8))
      .joinToString("") { "%02x".format(it) }

    val saved = VpbankStore.save(this, transaction, fingerprint)
    if (saved != null) {
      VpbankSyncWorker.enqueue(this)
      VpbankNotificationsModule.activeModule?.sendEvent("onTransaction", saved.toMap())
    }
  }

  companion object {
    private const val VPBANK_PACKAGE = "com.vnpay.vpbankonline"

    internal fun isEnabled(context: Context): Boolean {
      val listener = ComponentName(context, VpbankNotificationListener::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        return context.getSystemService(NotificationManager::class.java)
          .isNotificationListenerAccessGranted(listener)
      }
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      return enabled?.split(':')?.any { ComponentName.unflattenFromString(it) == listener } == true
    }
  }
}
