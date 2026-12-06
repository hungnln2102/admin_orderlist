package expo.modules.vpbanknotifications

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException

internal data class StoredTransaction(
  val accountKey: String,
  val accountMask: String?,
  val direction: String,
  val amount: Long,
  val balance: Long?,
  val content: String?,
  val receivedAt: Long,
  val fingerprint: String,
  val syncStatus: String,
  val syncError: String?,
  val accountLabel: String?,
  val syncedAt: Long?,
  val instrumentKind: String? = null
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "accountKey" to accountKey,
    "accountMask" to accountMask,
    "direction" to direction,
    "amount" to amount,
    "balance" to balance,
    "content" to content,
    "receivedAt" to receivedAt,
    "fingerprint" to fingerprint,
    "syncStatus" to syncStatus,
    "syncError" to syncError,
    "accountLabel" to accountLabel,
    "syncedAt" to syncedAt,
    "instrumentKind" to instrumentKind
  )

  fun toJson(): JSONObject = JSONObject()
    .put("accountKey", accountKey)
    .put("accountMask", accountMask ?: JSONObject.NULL)
    .put("instrumentKind", instrumentKind ?: JSONObject.NULL)
    .put("direction", direction)
    .put("amount", amount)
    .put("balance", balance ?: JSONObject.NULL)
    .put("content", content ?: JSONObject.NULL)
    .put("receivedAt", receivedAt)
    .put("fingerprint", fingerprint)
    .put("syncStatus", syncStatus)
    .put("syncError", syncError ?: JSONObject.NULL)
    .put("accountLabel", accountLabel ?: JSONObject.NULL)
    .put("syncedAt", syncedAt ?: JSONObject.NULL)
}

internal data class SyncConfig(
  val apiBaseUrl: String,
  val ingestKey: String?
)

internal object VpbankStore {
  private const val MAX_FINGERPRINTS = 64
  private const val MAX_MANUAL_REVIEW = 20
  private const val DEFAULT_API_BASE_URL = "https://admin.mavrykpremium.com"
  private var captureArmed = false

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "vpbank-last-transaction.json"))
  private fun sampleFile(context: Context) = AtomicFile(File(context.noBackupFilesDir, "vpbank-notification-sample.json"))
  private fun syncConfigFile(context: Context) = AtomicFile(File(context.noBackupFilesDir, "vpbank-sync-config.json"))

  @Synchronized
  fun captureSnapshot(context: Context): Pair<Boolean, VpbankSample?> {
    val sample = readJson(sampleFile(context))?.let { json ->
      val lines = json.optJSONArray("textLines")
      VpbankSample(
        receivedAt = json.optLong("receivedAt"),
        title = json.nullableString("title"),
        text = json.nullableString("text"),
        bigText = json.nullableString("bigText"),
        textLines = lines?.let { array -> List(array.length()) { array.getString(it) } }
      )
    }
    return captureArmed to sample
  }

  @Synchronized
  fun startCapture() {
    captureArmed = true
  }

  @Synchronized
  fun clearSample(context: Context) {
    captureArmed = false
    val file = sampleFile(context)
    file.delete()
    if (file.baseFile.exists()) throw IOException("Unable to remove the VPBank notification sample")
  }

  @Synchronized
  fun capture(context: Context, readSample: () -> VpbankSample): VpbankSample? {
    if (!captureArmed) return null
    val sample = readSample().sanitized() ?: return null
    val json = JSONObject()
      .put("receivedAt", sample.receivedAt)
      .put("title", sample.title ?: JSONObject.NULL)
      .put("text", sample.text ?: JSONObject.NULL)
      .put("bigText", sample.bigText ?: JSONObject.NULL)
      .put("textLines", sample.textLines?.let { JSONArray(it) } ?: JSONObject.NULL)
    if (!writeJson(sampleFile(context), json)) return null
    captureArmed = false
    return sample
  }

  @Synchronized
  fun readSyncConfig(context: Context): SyncConfig {
    val json = readJson(syncConfigFile(context))
    val url = json?.nullableString("apiBaseUrl")?.takeIf { it.isNotBlank() } ?: DEFAULT_API_BASE_URL
    val key = json?.nullableString("ingestKey")?.takeIf { it.isNotBlank() }
    return SyncConfig(apiBaseUrl = url, ingestKey = key)
  }

  @Synchronized
  fun saveSyncConfig(context: Context, apiBaseUrl: String?, ingestKey: String?): Boolean {
    val current = readSyncConfig(context)
    val nextUrl = apiBaseUrl?.trim()?.takeIf { it.isNotEmpty() } ?: current.apiBaseUrl
    val nextKey = when {
      ingestKey == null -> current.ingestKey
      ingestKey.trim().isEmpty() -> null
      else -> ingestKey.trim()
    }
    val json = JSONObject()
      .put("apiBaseUrl", nextUrl)
      .put("ingestKey", nextKey ?: JSONObject.NULL)
    return writeJson(syncConfigFile(context), json)
  }

  @Synchronized
  fun readAll(context: Context): List<StoredTransaction> {
    val root = readJson(file(context)) ?: return emptyList()
    val accountsObj = root.optJSONObject("accounts")
    if (accountsObj != null) {
      val list = mutableListOf<StoredTransaction>()
      val keys = accountsObj.keys()
      while (keys.hasNext()) {
        val key = keys.next()
        accountsObj.optJSONObject(key)?.let(::parseStoredTransaction)?.let(list::add)
      }
      return list.sortedByDescending { it.receivedAt }
    }
    // Tương thích ngược với định dạng cũ 1 giao dịch
    return parseLegacyTransaction(root)?.let { listOf(it) } ?: emptyList()
  }

  @Synchronized
  fun read(context: Context): StoredTransaction? = readAll(context).firstOrNull()

  @Synchronized
  fun readPending(context: Context): List<StoredTransaction> {
    val root = readJson(file(context)) ?: return emptyList()
    val queue = root.optJSONArray("pending") ?: return emptyList()
    val list = mutableListOf<StoredTransaction>()
    for (i in 0 until queue.length()) {
      queue.optJSONObject(i)?.let(::parseStoredTransaction)?.let(list::add)
    }
    return list.sortedBy { it.receivedAt }
  }

  @Synchronized
  fun readRetryable(context: Context): List<StoredTransaction> =
    readPending(context).filter { isRetryable(it.syncStatus) }

  @Synchronized
  fun save(context: Context, transaction: ParsedTransaction, fingerprint: String): StoredTransaction? {
    val root = readJson(file(context)) ?: JSONObject()
    val previousFingerprints = root.optJSONArray("fingerprints") ?: JSONArray()
    val pendingArr = root.optJSONArray("pending") ?: JSONArray()
    if ((0 until previousFingerprints.length()).any { previousFingerprints.optString(it) == fingerprint } ||
      (0 until pendingArr.length()).any { pendingArr.optJSONObject(it)?.optString("fingerprint") == fingerprint }
    ) {
      return null
    }

    val accountMask = transaction.accountMask?.trim()?.takeIf { it.isNotEmpty() }
    val accountKey = when {
      accountMask == null -> "DEFAULT"
      transaction.instrumentKind == "CARD" -> "CARD:$accountMask"
      else -> accountMask
    }
    val stored = StoredTransaction(
      accountKey = accountKey,
      accountMask = transaction.accountMask,
      direction = transaction.direction,
      amount = transaction.amount,
      balance = transaction.balance,
      content = transaction.content,
      receivedAt = transaction.receivedAt,
      fingerprint = fingerprint,
      syncStatus = "PENDING",
      syncError = null,
      accountLabel = null,
      syncedAt = null,
      instrumentKind = transaction.instrumentKind
    )

    val accountsObj = root.optJSONObject("accounts") ?: JSONObject()
    val existingForAccount = accountsObj.optJSONObject(accountKey)?.let(::parseStoredTransaction)
    if (existingForAccount == null || stored.receivedAt >= existingForAccount.receivedAt) {
      accountsObj.put(accountKey, stored.toJson())
    }

    val pendingList = mutableListOf<JSONObject>()
    for (i in 0 until pendingArr.length()) {
      pendingArr.optJSONObject(i)?.let(pendingList::add)
    }
    pendingList.add(stored.toJson())

    val fingerprints = JSONArray()
    for (index in maxOf(0, previousFingerprints.length() - MAX_FINGERPRINTS + 1) until previousFingerprints.length()) {
      fingerprints.put(previousFingerprints.getString(index))
    }
    fingerprints.put(fingerprint)

    val nextRoot = JSONObject()
      .put("accounts", accountsObj)
      .put("pending", retainPending(pendingList))
      .put("fingerprints", fingerprints)
    return if (writeJson(file(context), nextRoot)) stored else null
  }

  @Synchronized
  fun updateSyncResult(
    context: Context,
    fingerprint: String,
    syncStatus: String,
    syncError: String?,
    accountLabel: String?,
    syncedAt: Long?
  ): Boolean {
    val root = readJson(file(context)) ?: return false
    val accountsObj = root.optJSONObject("accounts") ?: return false

    val keys = accountsObj.keys()
    while (keys.hasNext()) {
      val key = keys.next()
      val existing = accountsObj.optJSONObject(key)?.let(::parseStoredTransaction) ?: continue
      if (existing.fingerprint == fingerprint) {
        val next = existing.copy(
          syncStatus = syncStatus,
          syncError = syncError,
          accountLabel = accountLabel ?: existing.accountLabel,
          syncedAt = syncedAt ?: existing.syncedAt
        )
        accountsObj.put(key, next.toJson())
      }
    }

    val pendingArr = root.optJSONArray("pending") ?: JSONArray()
    val nextPending = mutableListOf<JSONObject>()
    for (i in 0 until pendingArr.length()) {
      val obj = pendingArr.optJSONObject(i) ?: continue
      val item = parseStoredTransaction(obj) ?: continue
      if (item.fingerprint == fingerprint) {
        if (syncStatus == "SYNCED") {
          continue
        }
        nextPending.add(
          item.copy(
            syncStatus = syncStatus,
            syncError = syncError,
            accountLabel = accountLabel ?: item.accountLabel,
            syncedAt = syncedAt ?: item.syncedAt
          ).toJson()
        )
      } else {
        nextPending.add(obj)
      }
    }

    val nextRoot = JSONObject()
      .put("accounts", accountsObj)
      .put("pending", retainPending(nextPending))
      .put("fingerprints", root.optJSONArray("fingerprints") ?: JSONArray())
    return writeJson(file(context), nextRoot)
  }

  private fun isRetryable(status: String): Boolean = status == "PENDING"

  private fun retainPending(pending: List<JSONObject>): JSONArray {
    val manualReview = pending.filterNot { isRetryable(it.optString("syncStatus", "PENDING")) }
    val discarded = manualReview.dropLast(MAX_MANUAL_REVIEW).toSet()
    return JSONArray(pending.filterNot { it in discarded })
  }

  private fun parseStoredTransaction(json: JSONObject): StoredTransaction? {
    val direction = json.optString("direction").takeIf { it == "in" || it == "out" } ?: return null
    val amount = json.optLong("amount").takeIf { it > 0 } ?: return null
    val receivedAt = json.optLong("receivedAt").takeIf { it > 0 } ?: return null
    val accountMask = json.nullableString("accountMask")
    val accountKey = json.nullableString("accountKey") ?: accountMask ?: "DEFAULT"
    return StoredTransaction(
      accountKey = accountKey,
      accountMask = accountMask,
      direction = direction,
      amount = amount,
      balance = if (json.isNull("balance")) null else json.optLong("balance"),
      content = json.nullableString("content"),
      receivedAt = receivedAt,
      fingerprint = json.optString("fingerprint"),
      syncStatus = json.nullableString("syncStatus") ?: "PENDING",
      syncError = json.nullableString("syncError"),
      accountLabel = json.nullableString("accountLabel"),
      syncedAt = if (json.isNull("syncedAt")) null else json.optLong("syncedAt"),
      instrumentKind = json.nullableString("instrumentKind")
    )
  }

  private fun parseLegacyTransaction(json: JSONObject): StoredTransaction? {
    val direction = json.optString("direction").takeIf { it == "in" || it == "out" } ?: return null
    val amount = json.optLong("amount").takeIf { it > 0 } ?: return null
    val receivedAt = json.optLong("receivedAt").takeIf { it > 0 } ?: return null
    return StoredTransaction(
      accountKey = "DEFAULT",
      accountMask = null,
      direction = direction,
      amount = amount,
      balance = if (json.isNull("balance")) null else json.optLong("balance"),
      content = null,
      receivedAt = receivedAt,
      fingerprint = "",
      syncStatus = "UNMAPPED",
      syncError = null,
      accountLabel = null,
      syncedAt = null
    )
  }

  private fun JSONObject.nullableString(key: String): String? =
    if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

  private fun readJson(file: AtomicFile): JSONObject? = try {
    JSONObject(file.readFully().toString(Charsets.UTF_8))
  } catch (_: FileNotFoundException) {
    null
  } catch (_: IOException) {
    null
  } catch (_: JSONException) {
    null
  }

  private fun writeJson(file: AtomicFile, json: JSONObject): Boolean {
    val stream = try {
      file.startWrite()
    } catch (_: IOException) {
      return false
    }

    return try {
      stream.write(json.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(stream)
      true
    } catch (_: IOException) {
      file.failWrite(stream)
      false
    }
  }
}
