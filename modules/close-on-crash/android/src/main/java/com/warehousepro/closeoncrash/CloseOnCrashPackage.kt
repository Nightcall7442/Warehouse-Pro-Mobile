package com.warehousepro.closeoncrash

import android.content.Context
import android.os.SystemClock
import com.facebook.react.bridge.ReactMarker
import com.facebook.react.bridge.ReactMarkerConstants
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler

/**
 * Сломалось — пусть закроется.
 *
 * Без expo-updates грубая ошибка закрывала приложение, и человек открывал его
 * заново. С ним ошибку забирает оно: первые секунды спасает запуск, а потом молчит —
 * экран остаётся пустым, а процесс живёт дальше. Спасать тут уже некому, поэтому
 * возвращаем прежнее поведение: приложение закрывается по-настоящему.
 *
 * На этом стоит и новая версия, включённая нажатием: сломанная закроется, а при
 * следующем запуске телефон сам вернётся к прежней. Проверяет это
 * scripts/android-selfupdate.mjs.
 */
class CloseOnCrashPackage : Package {
  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> = listOf(CloseOnCrash())
}

/** Столько после первого показа ошибки разбирает само expo-updates (ErrorRecovery.kt). */
private const val RESCUE_MS = 10_000L

private class CloseOnCrash : ReactNativeHostHandler {
  @Volatile private var shownAt = 0L

  init {
    ReactMarker.addListener(
      ReactMarker.MarkerListener { name, _, _ ->
        if (name == ReactMarkerConstants.CONTENT_APPEARED && shownAt == 0L) shownAt = SystemClock.uptimeMillis()
      }
    )
  }

  override fun onReactInstanceException(useDeveloperSupport: Boolean, exception: Exception) {
    if (shownAt != 0L && SystemClock.uptimeMillis() - shownAt > RESCUE_MS) throw exception
  }
}
