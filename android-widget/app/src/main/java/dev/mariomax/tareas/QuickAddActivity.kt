package dev.mariomax.tareas

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.updateAll
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

class QuickAddActivity : ComponentActivity() {
    private val voiceLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                ?.trim()
                .orEmpty()
            if (spoken.isNotEmpty()) {
                saveAndClose(spoken)
                return@registerForActivityResult
            }
        }
        finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val config = Prefs.loadConfig(this)
        if (!config.isComplete) {
            Toast.makeText(this, "Configura el token de acceso en Max Tareas.", Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.EXTRA_SETTINGS, true))
            finish()
            return
        }

        if (intent.getStringExtra(EXTRA_MODE) == MODE_VOICE) {
            launchVoiceInput()
            return
        }

        setContent {
            MaterialTheme {
                var title by remember { mutableStateOf("") }
                var busy by remember { mutableStateOf(false) }
                val focusRequester = remember { FocusRequester() }

                LaunchedEffect(Unit) {
                    focusRequester.requestFocus()
                }

                Surface(
                    shape = RoundedCornerShape(20.dp),
                    tonalElevation = 6.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp),
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("Nueva tarea", style = MaterialTheme.typography.titleMedium)
                        OutlinedTextField(
                            value = title,
                            onValueChange = { title = it },
                            placeholder = { Text("Escribe la tarea…") },
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(focusRequester),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(
                                onDone = {
                                    if (!busy && title.isNotBlank()) {
                                        busy = true
                                        saveAndClose(title)
                                    }
                                },
                            ),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.End,
                        ) {
                            TextButton(onClick = { finish() }) {
                                Text("Cancelar")
                            }
                            Button(
                                enabled = !busy && title.isNotBlank(),
                                onClick = {
                                    busy = true
                                    saveAndClose(title)
                                },
                            ) {
                                Text(if (busy) "Guardando…" else "Guardar")
                            }
                        }
                    }
                }
            }
        }
    }

    private fun launchVoiceInput() {
        val voiceIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-ES")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Di la tarea")
        }
        runCatching {
            voiceLauncher.launch(voiceIntent)
        }.onFailure {
            Toast.makeText(this, "No hay dictado por voz disponible en este móvil.", Toast.LENGTH_LONG).show()
            finish()
        }
    }

    private fun saveAndClose(rawTitle: String) {
        val config = Prefs.loadConfig(this)
        lifecycleScope.launch {
            val res = TareasApi.quickAddTask(config, rawTitle)
            res.onSuccess { savedTitle ->
                Toast.makeText(this@QuickAddActivity, "Añadida: $savedTitle", Toast.LENGTH_SHORT).show()
                MyDayWidget().updateAll(this@QuickAddActivity)
            }.onFailure {
                Toast.makeText(this@QuickAddActivity, "No se pudo guardar la tarea.", Toast.LENGTH_LONG).show()
            }
            finish()
        }
    }

    companion object {
        const val EXTRA_MODE = "mode"
        const val MODE_TYPE = "type"
        const val MODE_VOICE = "voice"
    }
}
