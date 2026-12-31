package dev.mariomax.tareas

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SyncWorker.schedule(this)

        val openSettings = intent.getBooleanExtra(EXTRA_SETTINGS, false)
        val initialConfig = Prefs.loadConfig(this)

        // Si ya está configurada, abre directamente la webapp en Chrome Custom Tabs.
        if (!openSettings && initialConfig.isComplete) {
            openWebApp(this, initialConfig.baseUrl)
            finish()
            return
        }

        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    val scope = rememberCoroutineScope()
                    var baseUrl by remember { mutableStateOf(initialConfig.baseUrl) }
                    var clientId by remember { mutableStateOf(initialConfig.clientId) }
                    var clientSecret by remember { mutableStateOf(initialConfig.clientSecret) }
                    var busy by remember { mutableStateOf(false) }
                    var status by remember { mutableStateOf("") }

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("Max Tareas — Widgets", style = MaterialTheme.typography.headlineSmall)
                        Text(
                            "Pega el Service Token de Cloudflare Access una sola vez para activar los widgets.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        OutlinedTextField(
                            value = baseUrl,
                            onValueChange = { baseUrl = it },
                            label = { Text("URL de la web") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = clientId,
                            onValueChange = { clientId = it },
                            label = { Text("CF-Access-Client-Id") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = clientSecret,
                            onValueChange = { clientSecret = it },
                            label = { Text("CF-Access-Client-Secret") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (status.isNotEmpty()) {
                            Text(status, style = MaterialTheme.typography.bodySmall)
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Button(
                                enabled = !busy,
                                onClick = {
                                    Prefs.saveConfig(this@MainActivity, baseUrl, clientId, clientSecret)
                                    val saved = Prefs.loadConfig(this@MainActivity)
                                    if (!saved.isComplete) {
                                        status = "Completa los tres campos."
                                        return@Button
                                    }
                                    busy = true
                                    status = "Comprobando conexión…"
                                    scope.launch {
                                        val res = TareasApi.fetchMyDay(saved)
                                        busy = false
                                        res.onSuccess { tasks ->
                                            Prefs.saveMyDay(this@MainActivity, tasks)
                                            MyDayWidget().updateAll(this@MainActivity)
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Guardado (${tasks.size} en Mi día)",
                                                Toast.LENGTH_SHORT,
                                            ).show()
                                            openWebApp(this@MainActivity, saved.baseUrl)
                                            finish()
                                        }.onFailure { err ->
                                            status = "Error al conectar: ${err.message ?: "desconocido"}"
                                        }
                                    }
                                },
                            ) {
                                Text(if (busy) "Probando…" else "Guardar y abrir")
                            }
                            OutlinedButton(
                                onClick = {
                                    openWebApp(this@MainActivity, baseUrl.ifBlank { Prefs.DEFAULT_URL })
                                },
                            ) {
                                Text("Abrir web")
                            }
                        }
                    }
                }
            }
        }
    }

    companion object {
        const val EXTRA_SETTINGS = "open_settings"

        fun openWebApp(context: Context, url: String) {
            runCatching {
                CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(url))
            }
        }
    }
}
