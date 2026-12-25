package com.freddudo.dicionariodeportuguesangola.inappupdate

import android.app.Activity
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallState
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val FLEXIBLE_UPDATE_REQUEST_CODE = 42719

class InAppUpdateModule : Module() {
  private var appUpdateManager: AppUpdateManager? = null
  private var installListener: InstallStateUpdatedListener? = null

  private fun getManager(): AppUpdateManager? {
    val context = appContext.reactContext ?: return null
    val existing = appUpdateManager
    if (existing != null) return existing
    return AppUpdateManagerFactory.create(context).also { appUpdateManager = it }
  }

  private fun mapInstallStatus(status: Int): String = when (status) {
    InstallStatus.PENDING -> "pending"
    InstallStatus.DOWNLOADING -> "downloading"
    InstallStatus.DOWNLOADED -> "downloaded"
    InstallStatus.INSTALLING -> "installing"
    InstallStatus.INSTALLED -> "installed"
    InstallStatus.FAILED -> "failed"
    InstallStatus.CANCELED -> "canceled"
    else -> "unknown"
  }

  private fun unregisterListener() {
    val listener = installListener ?: return
    try {
      appUpdateManager?.unregisterListener(listener)
    } catch (_: Throwable) {
      // Ignore cleanup errors on teardown.
    }
    installListener = null
  }

  private fun ensureListenerRegistered(manager: AppUpdateManager) {
    if (installListener != null) return
    val listener = InstallStateUpdatedListener { state: InstallState ->
      val status = mapInstallStatus(state.installStatus())
      val downloaded = state.bytesDownloaded()
      val total = state.totalBytesToDownload()
      val progress = if (total > 0L) {
        ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
      } else {
        null
      }

      sendEvent(
        "onInstallStateChange",
        mapOf(
          "status" to status,
          "bytesDownloaded" to downloaded.toDouble(),
          "totalBytesToDownload" to total.toDouble(),
          "progress" to progress
        )
      )

      if (
        state.installStatus() == InstallStatus.INSTALLED ||
        state.installStatus() == InstallStatus.FAILED ||
        state.installStatus() == InstallStatus.CANCELED
      ) {
        unregisterListener()
      }
    }
    installListener = listener
    manager.registerListener(listener)
  }

  override fun definition() = ModuleDefinition {
    Name("InAppUpdate")

    Events("onInstallStateChange")

    OnDestroy {
      unregisterListener()
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == FLEXIBLE_UPDATE_REQUEST_CODE && payload.resultCode != Activity.RESULT_OK) {
        sendEvent(
          "onInstallStateChange",
          mapOf(
            "status" to "canceled",
            "bytesDownloaded" to 0.0,
            "totalBytesToDownload" to 0.0,
            "progress" to null
          )
        )
        unregisterListener()
      }
    }

    AsyncFunction("checkUpdate") { promise: Promise ->
      val manager = getManager()
      if (manager == null) {
        promise.resolve(
          mapOf(
            "supported" to false,
            "updateAvailable" to false,
            "flexibleAllowed" to false,
            "availableVersionCode" to 0,
            "installStatus" to "unknown"
          )
        )
        return@AsyncFunction
      }

      manager.appUpdateInfo
        .addOnSuccessListener { info ->
          val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
          val flexibleAllowed = info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)
          val statusInt = info.installStatus()
          if (statusInt == InstallStatus.PENDING || statusInt == InstallStatus.DOWNLOADING) {
            ensureListenerRegistered(manager)
          }
          promise.resolve(
            mapOf(
              "supported" to true,
              "updateAvailable" to available,
              "flexibleAllowed" to flexibleAllowed,
              "availableVersionCode" to info.availableVersionCode(),
              "installStatus" to mapInstallStatus(statusInt)
            )
          )
        }
        .addOnFailureListener {
          promise.resolve(
            mapOf(
              "supported" to false,
              "updateAvailable" to false,
              "flexibleAllowed" to false,
              "availableVersionCode" to 0,
              "installStatus" to "unknown"
            )
          )
        }
    }

    AsyncFunction("startFlexibleUpdate") { promise: Promise ->
      val manager = getManager()
      val activity = appContext.currentActivity
      if (manager == null || activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }

      manager.appUpdateInfo
        .addOnSuccessListener { info ->
          val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
          val flexibleAllowed = info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)
          if (!available || !flexibleAllowed) {
            promise.resolve(false)
            return@addOnSuccessListener
          }

          try {
            ensureListenerRegistered(manager)
            val options = AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build()
            val started = manager.startUpdateFlowForResult(
              info,
              activity,
              options,
              FLEXIBLE_UPDATE_REQUEST_CODE
            )
            promise.resolve(started)
          } catch (_: Throwable) {
            unregisterListener()
            promise.resolve(false)
          }
        }
        .addOnFailureListener {
          promise.resolve(false)
        }
    }

    AsyncFunction("completeUpdate") { promise: Promise ->
      val manager = getManager()
      if (manager == null) {
        promise.resolve(false)
        return@AsyncFunction
      }

      manager.completeUpdate()
        .addOnSuccessListener {
          unregisterListener()
          promise.resolve(true)
        }
        .addOnFailureListener {
          promise.resolve(false)
        }
    }
  }
}
