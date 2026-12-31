package dev.mariomax.tareas

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONArray
import org.json.JSONObject

data class MyDayTask(val id: String, val title: String)

data class WidgetConfig(
    val baseUrl: String,
    val clientId: String,
    val clientSecret: String,
) {
    val isComplete: Boolean
        get() = baseUrl.isNotBlank() && clientId.isNotBlank() && clientSecret.isNotBlank()
}

// Almacena de forma cifrada la URL y el Service Token de Cloudflare Access en el dispositivo.
object Prefs {
    const val DEFAULT_URL = "https://tareas.mariomax.workers.dev"
    private const val PREFS_NAME = "tareas_widget_secure"
    private const val KEY_URL = "base_url"
    private const val KEY_CLIENT_ID = "client_id"
    private const val KEY_CLIENT_SECRET = "client_secret"
    private const val KEY_TASKS_JSON = "myday_tasks"
    private const val KEY_ERROR = "myday_error"

    private fun store(context: Context) = EncryptedSharedPreferences.create(
        context,
        PREFS_NAME,
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    fun loadConfig(context: Context): WidgetConfig {
        val prefs = store(context)
        return WidgetConfig(
            baseUrl = prefs.getString(KEY_URL, DEFAULT_URL) ?: DEFAULT_URL,
            clientId = prefs.getString(KEY_CLIENT_ID, "") ?: "",
            clientSecret = prefs.getString(KEY_CLIENT_SECRET, "") ?: "",
        )
    }

    fun saveConfig(context: Context, baseUrl: String, clientId: String, clientSecret: String) {
        val normalized = baseUrl.trim().trimEnd('/')
        store(context).edit()
            .putString(KEY_URL, normalized.ifEmpty { DEFAULT_URL })
            .putString(KEY_CLIENT_ID, clientId.trim())
            .putString(KEY_CLIENT_SECRET, clientSecret.trim())
            .apply()
    }

    fun saveMyDay(context: Context, tasks: List<MyDayTask>) {
        val array = JSONArray()
        tasks.forEach { task ->
            array.put(JSONObject().put("id", task.id).put("title", task.title))
        }
        store(context).edit()
            .putString(KEY_TASKS_JSON, array.toString())
            .remove(KEY_ERROR)
            .apply()
    }

    fun saveError(context: Context, message: String) {
        store(context).edit().putString(KEY_ERROR, message).apply()
    }

    fun loadError(context: Context): String? =
        store(context).getString(KEY_ERROR, null)

    fun loadMyDay(context: Context): List<MyDayTask> {
        val raw = store(context).getString(KEY_TASKS_JSON, null) ?: return emptyList()
        return runCatching {
            val array = JSONArray(raw)
            buildList(array.length()) {
                for (i in 0 until array.length()) {
                    val item = array.getJSONObject(i)
                    add(MyDayTask(item.getString("id"), item.getString("title")))
                }
            }
        }.getOrDefault(emptyList())
    }
}
