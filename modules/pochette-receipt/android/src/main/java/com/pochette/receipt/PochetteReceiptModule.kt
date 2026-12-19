package com.pochette.receipt

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PochetteReceiptModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PochetteReceipt")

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
