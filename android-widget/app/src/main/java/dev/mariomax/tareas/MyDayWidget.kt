package dev.mariomax.tareas

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle

class MyDayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = MyDayWidget()
}

class RefreshMyDayAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val config = Prefs.loadConfig(context)
        if (!config.isComplete) {
            Prefs.saveError(context, "Abre la app para configurar.")
        } else {
            TareasApi.fetchMyDay(config)
                .onSuccess { tasks -> Prefs.saveMyDay(context, tasks) }
                .onFailure { Prefs.saveError(context, "Sin conexión.") }
        }
        MyDayWidget().updateAll(context)
    }
}

class MyDayWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val tasks = Prefs.loadMyDay(context)
        val error = Prefs.loadError(context)
        val openAppIntent = Intent(context, MainActivity::class.java)

        provideContent {
            GlanceTheme {
                MyDayContent(tasks = tasks, error = error, openAppIntent = openAppIntent)
            }
        }
    }
}

@Composable
private fun MyDayContent(
    tasks: List<MyDayTask>,
    error: String?,
    openAppIntent: Intent,
) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(GlanceTheme.colors.widgetBackground)
            .cornerRadius(20.dp)
            .padding(14.dp),
    ) {
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Mi día",
                style = TextStyle(
                    color = GlanceTheme.colors.onSurface,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                ),
                modifier = GlanceModifier
                    .defaultWeight()
                    .clickable(actionStartActivity(openAppIntent)),
            )
            Image(
                provider = ImageProvider(R.drawable.ic_refresh),
                contentDescription = "Actualizar",
                modifier = GlanceModifier
                    .size(28.dp)
                    .padding(4.dp)
                    .clickable(actionRunCallback<RefreshMyDayAction>()),
            )
        }

        Spacer(modifier = GlanceModifier.height(8.dp))

        when {
            !error.isNullOrBlank() && tasks.isEmpty() -> {
                Text(
                    text = error,
                    style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 13.sp),
                    modifier = GlanceModifier.clickable(actionStartActivity(openAppIntent)),
                )
            }
            tasks.isEmpty() -> {
                Text(
                    text = "No hay tareas en Mi día.",
                    style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 13.sp),
                    modifier = GlanceModifier.clickable(actionStartActivity(openAppIntent)),
                )
            }
            else -> {
                LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                    items(tasks, itemId = { it.id.hashCode().toLong() }) { task ->
                        Text(
                            text = "• ${task.title}",
                            style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 14.sp),
                            maxLines = 2,
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .padding(vertical = 5.dp)
                                .clickable(actionStartActivity(openAppIntent)),
                        )
                    }
                }
            }
        }
    }
}
