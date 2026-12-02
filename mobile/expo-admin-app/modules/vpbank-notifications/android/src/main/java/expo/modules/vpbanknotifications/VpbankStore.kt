package expo.modules.vpbanknotifications

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException

internal object VpbankStore {
  private const val MAX_FINGERPRINTS = 32
  private var captureArmed = false

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "vpbank-last-transaction.json"))
  private fun sampleFile(context: Context) = AtomicFile(File(context.noBackupFilesDir, "vpbank-notification-sample.json"))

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

  private fun JSONObject.nullableString(key: String): String? =
    if (isNull(key)) null else optString(key)

  @Synchronized
  fun read(context: Context): ParsedTransaction? = readJson(file(context))?.let { json ->
    ParsedTransaction(
      direction = json.optString("direction").takeIf { it == "in" || it == "out" } ?: return null,
      amount = json.optLong("amount").takeIf { it > 0 } ?: return null,
      balance = if (json.isNull("balance")) null else json.optLong("balance"),
      receivedAt = json.optLong("receivedAt").takeIf { it > 0 } ?: return null
    )
  }

  private fun readJson(file: AtomicFile): JSONObject? = try {
    JSONObject(file.readFully().toString(Charsets.UTF_8))
  } catch (_: FileNotFoundException) {
    null
  } catch (_: IOException) {
    null
  } catch (_: JSONException) {
    null
  }

  @Synchronized
  fun save(context: Context, transaction: ParsedTransaction, fingerprint: String): Boolean {
    val last = readJson(file(context))
    if (last != null && transaction.receivedAt < last.optLong("receivedAt")) return false
    val previous = last?.optJSONArray("fingerprints") ?: JSONArray()
    if ((0 until previous.length()).any { previous.optString(it) == fingerprint }) return false

    val fingerprints = JSONArray()
    for (index in maxOf(0, previous.length() - MAX_FINGERPRINTS + 1) until previous.length()) {
      fingerprints.put(previous.getString(index))
    }
    fingerprints.put(fingerprint)

    val json = JSONObject()
      .put("direction", transaction.direction)
      .put("amount", transaction.amount)
      .put("balance", transaction.balance ?: JSONObject.NULL)
      .put("receivedAt", transaction.receivedAt)
      .put("fingerprints", fingerprints)
    return writeJson(file(context), json)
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
