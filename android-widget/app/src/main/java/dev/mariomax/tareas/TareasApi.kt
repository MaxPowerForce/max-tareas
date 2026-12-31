package dev.mariomax.tareas

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object TareasApi {
    private const val TIMEOUT_MS = 15_000

    suspend fun fetchMyDay(config: WidgetConfig): Result<List<MyDayTask>> = withContext(Dispatchers.IO) {
        runCatching {
            val conn = openConnection("${config.baseUrl}/api/widget/myday", "GET", config)
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw IllegalStateException("HTTP $code")
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val array = json.getJSONArray("tasks")
                buildList(array.length()) {
                    for (i in 0 until array.length()) {
                        val item = array.getJSONObject(i)
                        add(MyDayTask(item.getString("id"), item.getString("title")))
                    }
                }
            } finally {
                conn.disconnect()
            }
        }
    }

    suspend fun quickAddTask(config: WidgetConfig, title: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val trimmed = title.trim()
            require(trimmed.isNotEmpty()) { "El título está vacío" }
            val conn = openConnection("${config.baseUrl}/api/widget/quick-add", "POST", config)
            try {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                val payload = JSONObject().put("title", trimmed).toString()
                conn.outputStream.bufferedWriter(Charsets.UTF_8).use { it.write(payload) }
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw IllegalStateException("HTTP $code")
                }
                trimmed
            } finally {
                conn.disconnect()
            }
        }
    }

    private fun openConnection(url: String, method: String, config: WidgetConfig): HttpURLConnection {
        return (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            instanceFollowRedirects = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("CF-Access-Client-Id", config.clientId)
            setRequestProperty("CF-Access-Client-Secret", config.clientSecret)
        }
    }
}
