package expo.modules.vpbanknotifications

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

internal class VpbankSyncWorker(
  context: Context,
  params: WorkerParameters
) : Worker(context, params) {
  override fun doWork(): Result {
    VpbankSyncClient.syncPendingBlocking(applicationContext, automatic = true, shouldStop = { isStopped })
    return if (VpbankStore.readRetryable(applicationContext).isEmpty()) Result.success() else Result.retry()
  }

  companion object {
    private const val UNIQUE_NAME = "vpbank-notification-sync"

    fun enqueue(context: Context) {
      if (VpbankStore.readRetryable(context).isEmpty()) return
      val request = OneTimeWorkRequestBuilder<VpbankSyncWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .build()
      WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
        UNIQUE_NAME,
        ExistingWorkPolicy.APPEND_OR_REPLACE,
        request
      )
    }
  }
}
