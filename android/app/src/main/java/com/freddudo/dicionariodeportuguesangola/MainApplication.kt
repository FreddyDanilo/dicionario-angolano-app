package com.freddudo.dicionariodeportuguesangola

import android.app.Application
import android.content.res.Configuration

import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactPackage
import com.facebook.react.ReactHost
import com.facebook.react.common.ReleaseLevel
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint

import expo.modules.ApplicationLifecycleDispatcher
import expo.modules.ExpoReactHostFactory

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    ExpoReactHostFactory.getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        }
    )
  }

  override fun onCreate() {
    super.onCreate()
    DefaultNewArchitectureEntryPoint.releaseLevel = try {
      ReleaseLevel.valueOf(BuildConfig.REACT_NATIVE_RELEASE_LEVEL.uppercase())
    } catch (e: IllegalArgumentException) {
      ReleaseLevel.STABLE
    }
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
  }

  // android-memory-trim: Glide memory pressure hooks
  override fun onTrimMemory(level: Int) {
    super.onTrimMemory(level)
    try {
      val glide = com.bumptech.glide.Glide.get(this)
      if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
        glide.clearMemory()
      } else {
        glide.trimMemory(level)
      }
    } catch (_: Throwable) {
      // Glide may not be initialized yet during early cold boot
    }
  }

  override fun onLowMemory() {
    super.onLowMemory()
    try {
      com.bumptech.glide.Glide.get(this).clearMemory()
    } catch (_: Throwable) {
      // Ignore if Glide is unavailable
    }
  }
}
