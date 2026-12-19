package com.pochette.receipt

import android.app.Activity
import android.content.IntentSender
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class PochetteReceiptModule : Module() {
  private val scanRequestCode = 48129
  private var pendingScan: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("PochetteReceipt")

    AsyncFunction("scanDocument") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("RECEIPT_SCANNER", "No active screen is available for scanning.", null)
        return@AsyncFunction
      }
      if (pendingScan != null) {
        promise.resolve(mapOf("canceled" to true))
        return@AsyncFunction
      }

      val options = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(false)
        .setPageLimit(1)
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
        .build()

      pendingScan = promise
      val scanner = GmsDocumentScanning.getClient(options)
      scanner.getStartScanIntent(activity)
        .addOnSuccessListener { intentSender: IntentSender ->
          try {
            activity.startIntentSenderForResult(intentSender, scanRequestCode, null, 0, 0, 0)
          } catch (error: Exception) {
            pendingScan = null
            promise.reject("RECEIPT_SCANNER", "Could not start the receipt scanner.", error)
          }
        }
        .addOnFailureListener { error: Exception ->
          pendingScan = null
          promise.reject("RECEIPT_SCANNER", "The receipt scanner is unavailable on this device.", error)
        }
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode != scanRequestCode) return@OnActivityResult
      val promise = pendingScan ?: return@OnActivityResult
      pendingScan = null

      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(mapOf("canceled" to true))
        return@OnActivityResult
      }

      val result = GmsDocumentScanningResult.fromActivityResultIntent(payload.data)
      val pageUri = result?.pages?.firstOrNull()?.imageUri
      if (pageUri == null) {
        promise.resolve(mapOf("canceled" to true))
        return@OnActivityResult
      }

      try {
        val dir = File(activity.cacheDir, "ImagePicker")
        if (!dir.exists()) dir.mkdirs()
        val dest = File(dir, "scan-${UUID.randomUUID()}.jpg")
        activity.contentResolver.openInputStream(pageUri)?.use { input ->
          dest.outputStream().use { output -> input.copyTo(output) }
        } ?: run {
          promise.reject("RECEIPT_IMAGE", "The scanned receipt image could not be opened.", null)
          return@OnActivityResult
        }

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(dest.absolutePath, bounds)
        promise.resolve(
          mapOf(
            "canceled" to false,
            "uri" to Uri.fromFile(dest).toString(),
            "width" to bounds.outWidth,
            "height" to bounds.outHeight,
          ),
        )
      } catch (error: Exception) {
        promise.reject("RECEIPT_IMAGE", "The scanned receipt image could not be saved.", error)
      }
    }

    OnDestroy {
      pendingScan?.resolve(mapOf("canceled" to true))
      pendingScan = null
    }

    AsyncFunction("recognizeReceipt") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      val source = Uri.parse(uri)
      if (context == null || source.scheme != "file") {
        promise.reject("RECEIPT_IMAGE", "The receipt image is unavailable.", null)
        return@AsyncFunction
      }

      try {
        val image = InputImage.fromFilePath(context, source)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        try {
          recognizer.process(image).addOnCompleteListener { task ->
            try {
              val lines = if (task.isSuccessful) {
                task.result?.textBlocks?.flatMap { block -> block.lines }
              } else null
              if (lines == null) {
                promise.reject("RECEIPT_OCR", "The receipt could not be read.", null)
              } else {
                val positionedLines = lines.mapNotNull { line ->
                  line.boundingBox?.let { box ->
                    mapOf("text" to line.text, "left" to box.left, "top" to box.top,
                      "right" to box.right, "bottom" to box.bottom)
                  }
                }
                promise.resolve(mapOf("lines" to lines.map { it.text }, "positionedLines" to positionedLines))
              }
            } finally {
              recognizer.close()
            }
          }
        } catch (_: Exception) {
          recognizer.close()
          promise.reject("RECEIPT_OCR", "The receipt could not be read.", null)
        }
      } catch (_: Exception) {
        promise.reject("RECEIPT_IMAGE", "The receipt image could not be opened.", null)
      }
    }
  }
}
