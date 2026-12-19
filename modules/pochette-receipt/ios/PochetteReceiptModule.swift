import ExpoModulesCore
import MLKitTextRecognition
import MLKitTextRecognitionCommon
import MLKitVision
import UIKit

public final class PochetteReceiptModule: Module {
  private let worker = DispatchQueue(label: "com.pochette.receipt", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("PochetteReceipt")

    AsyncFunction("recognizeReceipt") { (uri: String, promise: Promise) in
      self.worker.async {
        autoreleasepool {
          guard let url = URL(string: uri), url.isFileURL,
                let image = UIImage(contentsOfFile: url.path) else {
            promise.reject("RECEIPT_IMAGE", "The receipt image could not be opened.")
            return
          }

          let visionImage = VisionImage(image: image)
          visionImage.orientation = image.imageOrientation
          let recognizer = TextRecognizer.textRecognizer(options: TextRecognizerOptions())
          do {
            let text = try recognizer.results(in: visionImage)
            let lines = text.blocks.flatMap { $0.lines }
            let positionedLines = lines.map { line -> [String: Any] in
              ["text": line.text, "left": line.frame.minX, "top": line.frame.minY,
               "right": line.frame.maxX, "bottom": line.frame.maxY]
            }
            promise.resolve(["lines": lines.map { $0.text }, "positionedLines": positionedLines])
          } catch {
            promise.reject("RECEIPT_OCR", "The receipt could not be read.")
          }
        }
      }
    }
  }
}
