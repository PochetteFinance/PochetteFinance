package com.pochette.voice

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import java.util.UUID

object AssistantHandoff {
  private val actions = setOf(
    "expense", "income", "transfer", "fuel", "maintenance", "spending", "vehicle-spending",
    "balance", "net-worth", "budget-status", "goal-status", "wallet", "activity", "budgets",
    "savings", "vehicles", "home", "voice"
  )
  private const val MAX_AGE_MS = 120_000L
  private data class Request(
    val action: String, val inputs: Map<String, String>, val timestamp: Long, val enqueuedAt: Long
  )
  private val pending = LinkedHashMap<String, Request>()

  @Synchronized
  fun prepare(context: Context, action: String, inputs: Map<String, String?>): PendingIntent {
    require(action in actions)
    expire()
    if (pending.size >= 8) pending.remove(pending.keys.first())
    val token = UUID.randomUUID().toString()
    pending[token] = Request(action, inputs.mapNotNull { (key, value) ->
      value?.trim()?.takeIf { it.isNotEmpty() && it.length <= 120 }?.let { key to it }
    }.toMap(), System.currentTimeMillis(), SystemClock.elapsedRealtime())
    val launch = checkNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
    launch.action = Intent.ACTION_VIEW
    launch.data = Uri.parse("pochette://assistant-action").buildUpon().appendQueryParameter("token", token).build()
    launch.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE)
  }

  @Synchronized
  fun take(token: String): Map<String, Any>? {
    expire()
    val request = pending.remove(token) ?: return null
    return mapOf("action" to request.action, "inputs" to request.inputs, "timestamp" to request.timestamp.toDouble())
  }

  private fun expire() {
    val now = SystemClock.elapsedRealtime()
    pending.entries.removeAll { now - it.value.enqueuedAt > MAX_AGE_MS }
  }
}
