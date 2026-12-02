package expo.modules.vpbanknotifications

import android.content.Context
import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VpbankNotificationsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VpbankNotifications")
    Events("onTransaction", "onSample")

    Function("getSnapshot") {
      val context = requireContext()
      val (captureArmed, sample) = VpbankStore.captureSnapshot(context)
      mapOf(
        "permissionGranted" to VpbankNotificationListener.isEnabled(context),
        "transaction" to VpbankStore.read(context)?.toMap(),
        "captureArmed" to captureArmed,
        "sample" to sample?.toMap()
      )
    }

    AsyncFunction("startCapture") {
      check(VpbankNotificationListener.isEnabled(requireContext())) {
        "Notification listener access is required"
      }
      VpbankStore.startCapture()
    }

    AsyncFunction("clearSample") {
      VpbankStore.clearSample(requireContext())
    }

    AsyncFunction("openSettings") {
      requireContext().startActivity(
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    OnCreate { activeModule = this@VpbankNotificationsModule }
    OnDestroy {
      if (activeModule === this@VpbankNotificationsModule) activeModule = null
    }
  }

  private fun requireContext(): Context =
    requireNotNull(appContext.reactContext) { "Android context unavailable" }

  companion object {
    @Volatile
    internal var activeModule: VpbankNotificationsModule? = null
      private set
  }
}
