import ExpoModulesCore
import MLKitTextRecognition
import MLKitTextRecognitionCommon
import MLKitVision
import UIKit
import VisionKit

private final class DocumentScannerDelegate: NSObject, VNDocumentCameraViewControllerDelegate {
  private let completion: ([String: Any]?, Error?) -> Void
  private var finished = false

  init(completion: @escaping ([String: Any]?, Error?) -> Void) {
    self.completion = completion
  }

  private func finish(_ controller: VNDocumentCameraViewController, _ result: [String: Any]?, _ error: Error?) {
    guard !finished else { return }
    finished = true
    controller.dismiss(animated: true) {
      self.completion(result, error)
    }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    finish(controller, ["canceled": true], nil)
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
    finish(controller, nil, error)
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
    guard scan.pageCount > 0 else {
      finish(controller, ["canceled": true], nil)
      return
    }
    let image = scan.imageOfPage(at: 0)
    guard let data = image.jpegData(compressionQuality: 0.92),
          let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
      finish(controller, nil, NSError(domain: "PochetteReceipt", code: 1, userInfo: [NSLocalizedDescriptionKey: "The scanned receipt image could not be saved."]))
      return
    }
    let dir = caches.appendingPathComponent("ImagePicker", isDirectory: true)
    let dest = dir.appendingPathComponent("scan-\(UUID().uuidString).jpg")
    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      try data.write(to: dest, options: .atomic)
      let width = Int(image.size.width * image.scale)
      let height = Int(image.size.height * image.scale)
      finish(controller, ["canceled": false, "uri": dest.absoluteString, "width": width, "height": height], nil)
    } catch {
      finish(controller, nil, error)
    }
  }
}

public final class PochetteReceiptModule: Module {
  private let worker = DispatchQueue(label: "com.pochette.receipt", qos: .userInitiated)
  private var scannerDelegate: DocumentScannerDelegate?

  private func activePresenter() -> UIViewController? {
    let keyWindowRoot = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }?
      .windows
      .first { $0.isKeyWindow }?
      .rootViewController

    guard var current = keyWindowRoot ?? self.appContext?.utilities?.currentViewController() else {
      return nil
    }

    while let presented = current.presentedViewController, !presented.isBeingDismissed {
      current = presented
    }
    while current.isBeingDismissed, let parent = current.presentingViewController {
      current = parent
    }
    guard current.presentedViewController == nil,
          current.viewIfLoaded?.window != nil,
          !current.isBeingDismissed,
          !current.isBeingPresented else {
      return nil
    }
    return current
  }

  private func presentScanner(attempt: Int, promise: Promise) {
    guard VNDocumentCameraViewController.isSupported else {
      promise.reject("RECEIPT_SCANNER", "The document scanner is not supported on this device.")
      return
    }
    guard self.scannerDelegate == nil else {
      promise.resolve(["canceled": true])
      return
    }
    guard let presenter = self.activePresenter() else {
      if attempt < 4 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { [weak self] in
          guard let self = self else {
            promise.reject("RECEIPT_SCANNER", "Receipt scanner module was released.")
            return
          }
          self.presentScanner(attempt: attempt + 1, promise: promise)
        }
        return
      }
      promise.reject("RECEIPT_SCANNER", "No active screen is available for scanning.")
      return
    }

    let scanner = VNDocumentCameraViewController()
    scanner.modalPresentationStyle = .fullScreen
    let delegate = DocumentScannerDelegate { [weak self] result, error in
      DispatchQueue.main.async {
        self?.scannerDelegate = nil
        if let error = error {
          promise.reject("RECEIPT_SCANNER", error.localizedDescription)
        } else if let result = result {
          promise.resolve(result)
        } else {
          promise.resolve(["canceled": true])
        }
      }
    }
    self.scannerDelegate = delegate
    scanner.delegate = delegate
    presenter.present(scanner, animated: true)

    // UIKit silently drops present() if the presenter became invalid mid-transition.
    // Release the delegate and reject so JS can fall back to the standard camera picker.
    DispatchQueue.main.async { [weak self, weak scanner] in
      guard let self = self, self.scannerDelegate === delegate else { return }
      if scanner?.presentingViewController == nil {
        self.scannerDelegate = nil
        promise.reject("RECEIPT_SCANNER", "Could not present the document scanner.")
      }
    }
  }

  public func definition() -> ModuleDefinition {
    Name("PochetteReceipt")

    AsyncFunction("scanDocument") { (promise: Promise) in
      DispatchQueue.main.async { [weak self] in
        guard let self = self else {
          promise.reject("RECEIPT_SCANNER", "Receipt scanner module was released.")
          return
        }
        self.presentScanner(attempt: 0, promise: promise)
      }
    }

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
