package com.warehousepro.closeoncrash

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.bridge.ReactMarker
import com.facebook.react.bridge.ReactMarkerConstants
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import expo.modules.core.interfaces.ReactNativeHostHandler
import java.lang.ref.WeakReference

/**
 * Сломалось — пусть откроется прежнее или закроется, а не стоит пустым.
 *
 * Без expo-updates грубая ошибка закрывала приложение, и человек открывал его
 * заново. С ним ошибку забирает оно и в двух случаях бросает человека на полпути:
 *
 * — ошибка позже первых секунд. Оно молчит: экран пуст, а процесс живёт дальше.
 *   Спасать тут некому — закрываемся по-настоящему, как раньше;
 * — ошибка до первого экрана: так ломается приехавшая версия. Оно запускает
 *   прежнюю, но про окно React Native к этой минуте уже забыл (attachedSurfaces в
 *   ReactHostImpl.kt), и человек так и смотрел бы на заставку. Открываем окно
 *   заново; не помогло — закрываемся. Это github.com/expo/expo/issues/53933:
 *   починят у Expo — здесь убрать.
 *
 * Версия, которая сломалась уже на экране, прежней не уступит: её лечит только
 * следующая. Поэтому и выпускают сначала на часть телефонов (README).
 * Проверяет всё это scripts/android-selfupdate.mjs.
 */
class CloseOnCrashPackage : Package {
  private val guard = CloseOnCrash()

  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> = listOf(guard)

  /** Спрашивают при каждом новом окне и дают само окно: слушать его незачем, нужно лишь знать, какое открыто. */
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> {
    guard.window = (activityContext as? Activity)?.let { WeakReference(it) }
    return emptyList()
  }
}

/** Столько ошибки разбирает само expo-updates: и после первого показа (ErrorRecovery.kt), и до него — там с запасом. */
private const val RESCUE_MS = 10_000L

private class CloseOnCrash : ReactNativeHostHandler {
  /** Слежение запускает код и без окна: тогда прежняя версия работает и так. */
  var window: WeakReference<Activity>? = null

  @Volatile private var shownAt = 0L
  @Volatile private var broke: Exception? = null
  private var reopened = false
  private val ui = Handler(Looper.getMainLooper())
  private val look = Runnable { rescue() }

  init {
    ReactMarker.addListener(
      ReactMarker.MarkerListener { name, _, _ ->
        if (name == ReactMarkerConstants.CONTENT_APPEARED && shownAt == 0L) shownAt = SystemClock.uptimeMillis()
      }
    )
  }

  override fun onReactInstanceException(useDeveloperSupport: Boolean, exception: Exception) {
    if (shownAt == 0L) {
      broke = broke ?: exception
      lookLater()
    } else if (SystemClock.uptimeMillis() - shownAt > RESCUE_MS) {
      throw exception
    }
  }

  private fun lookLater() {
    ui.removeCallbacks(look)
    ui.postDelayed(look, RESCUE_MS)
  }

  private fun rescue() {
    val open = window?.get() ?: return
    if (shownAt != 0L || open.isFinishing || open.isDestroyed) return
    if (reopened) broke?.let { throw it }
    reopened = true
    open.recreate()
    lookLater()
  }
}
