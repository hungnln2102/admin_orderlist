package expo.modules.vpbanknotifications

import android.content.Context
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

internal data class SyncOutcome(
  val status: String,
  val error: String?,
  val accountLabel: String?
)

internal object VpbankSyncClient {
  private val executor = Executors.newSingleThreadExecutor()

  fun syncPendingAsync(context: Context, onUpdated: (() -> Unit)? = null) {
    val appContext = context.applicationContext
    executor.execute {
      val pending = VpbankStore.readPending(appContext)
      if (pending.isEmpty()) return@execute
      val config = VpbankStore.readSyncConfig(appContext)
      var changed = false
      for (item in pending) {
        val outcome = postTransaction(config, item)
        VpbankStore.updateSyncResult(
          context = appContext,
          fingerprint = item.fingerprint,
          syncStatus = outcome.status,
          syncError = outcome.error,
          accountLabel = outcome.accountLabel,
          syncedAt = if (outcome.status == "SYNCED") System.currentTimeMillis() else null
        )
        changed = true
      }
      if (changed) {
        onUpdated?.invoke()
      }
    }
  }

  fun syncPendingBlocking(context: Context): Int {
    val appContext = context.applicationContext
    val pending = VpbankStore.readPending(appContext)
    if (pending.isEmpty()) return 0
    val config = VpbankStore.readSyncConfig(appContext)
    var syncedCount = 0
    for (item in pending) {
      val outcome = postTransaction(config, item)
      VpbankStore.updateSyncResult(
        context = appContext,
        fingerprint = item.fingerprint,
        syncStatus = outcome.status,
        syncError = outcome.error,
        accountLabel = outcome.accountLabel,
        syncedAt = if (outcome.status == "SYNCED") System.currentTimeMillis() else null
      )
      if (outcome.status == "SYNCED") syncedCount += 1
    }
    return syncedCount
  }

  private fun postTransaction(config: SyncConfig, item: StoredTransaction): SyncOutcome {
    val ingestKey = config.ingestKey?.trim()
    if (ingestKey.isNullOrEmpty()) {
      return SyncOutcome("UNCONFIGURED", "Chưa nhập mã xác thực thiết bị.", null)
    }
    val accountMask = item.accountMask?.trim()
    if (accountMask.isNullOrEmpty()) {
      return SyncOutcome("UNMAPPED", "Thông báo thiếu thông tin tài khoản để đối chiếu.", null)
    }

    val endpoint = "${config.apiBaseUrl.trimEnd('/')}/api/webhooks/vpbank-notifications"
    var connection: HttpURLConnection? = null
    return try {
      connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 10_000
        readTimeout = 15_000
        doOutput = true
        setRequestProperty("Content-Type", "application/json; charset=utf-8")
        setRequestProperty("Accept", "application/json")
        setRequestProperty("X-API-KEY", ingestKey)
      }

      val payload = JSONObject()
        .put("accountMask", accountMask)
        .put("direction", item.direction)
        .put("amount", item.amount)
        .put("balance", item.balance ?: JSONObject.NULL)
        .put("content", item.content ?: JSONObject.NULL)
        .put("receivedAt", item.receivedAt)
        .put("fingerprint", item.fingerprint)

      OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { writer ->
        writer.write(payload.toString())
        writer.flush()
      }

      val code = connection.responseCode
      val stream = if (code in 200..299) connection.inputStream else connection.errorStream
      val body = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use(BufferedReader::readText) }.orEmpty()
      val json = runCatching { JSONObject(body) }.getOrNull()

      when {
        code in 200..299 && json?.optBoolean("applied", false) == true -> {
          val label = json.optString("accountLabel").takeIf { it.isNotBlank() }
          SyncOutcome("SYNCED", null, label)
        }
        code in 200..299 -> {
          val reason = json?.optString("reason")
          val message = when (reason) {
            "ACCOUNT_NOT_FOUND" -> "Chưa tìm thấy tài khoản VPBank khớp $accountMask trên hệ thống."
            "AMBIGUOUS_ACCOUNT" -> "Có nhiều hơn 1 tài khoản VPBank trùng mask $accountMask."
            else -> json?.optString("message")?.takeIf { it.isNotBlank() } ?: "Không đối chiếu được tài khoản."
          }
          SyncOutcome("UNMAPPED", message, null)
        }
        code == 401 -> SyncOutcome("FAILED", "Sai mã xác thực thiết bị (HTTP 401).", null)
        else -> {
          val msg = json?.optString("message")?.takeIf { it.isNotBlank() } ?: "Lỗi máy chủ HTTP $code."
          SyncOutcome("FAILED", msg, null)
        }
      }
    } catch (err: Exception) {
      SyncOutcome("FAILED", err.message ?: "Lỗi kết nối tới máy chủ.", null)
    } finally {
      connection?.disconnect()
    }
  }
}
