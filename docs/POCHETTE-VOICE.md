# Pochette Voice

Open Voice from the dashboard, Settings → Pochette Voice, or a Quick Voice home-screen widget. The widget opens the foreground app and the existing lock must be cleared before the microphone can start. Turn off **Listen on open** to start listening manually. Type a command whenever speech is unavailable.

Open **More → Voice practice** or tap **Practice** in Voice to try three short lessons. Speak, type, or tap the example. The sample transactions exist only for the lesson and never appear in your ledger or sync.

The guide lists commands from the same registry used by the assistant. Try an expense, a spending question, or **What can you do?** Guide examples load as editable drafts. New transactions ask for confirmation by default, and edits, deletes, transfers, and other changes require review. Internal transfers record movements between the accounts in Pochette. Recurring rules use Pochette's existing manual confirmation flow when a payment is due.

With **Hey Pochette** enabled, keep the app open and unlocked. Say the name once and wait for **Listening**. If the phone keeps missing the name, say “Hey” twice about a second apart. A partial, alternative or approximate wake match can only open the microphone. The **Test wake phrase** option in Voice settings displays what your device hears during the test.

Try **Add a lunch expense**, then **Twelve dollars from Cash**. When the preview appears, say **Make that fifteen**, **Charge it to Bank**, **Put it under groceries**, **That was yesterday** or **Add a note team lunch**. Say **Confirm expense** after checking the result. Inferred purchases always require review. Only new expenses, income and internal transfers support spoken confirmation. Other writes require tapping Confirm.

The dock listens for the next turn after a reply and retries once after an unrecognized command or missed confirmation. If it pauses with a draft, tap the mic or wake it again before confirming. Say **Start over** to discard a draft or **Close Voice** to finish. A draft expires after two minutes of inactivity. The wake phrase remains available when enabled.

Other quick commands include **Coffee five dollars**, **Fifty bucks for fuel**, **Spending this week** and **Cash balance please**. Short purchases without a verb require a currency and a known category or alias. If the app asks which wallet to use, say its name or its position, such as **the second one**.

## Offline speech and privacy

- Android voice input requires Android 13 or later and an on-device recognition provider with English language resources. If the provider cannot transcribe offline, use typed commands or install an English speech pack in device settings. Spoken responses use an installed Android TTS voice that reports it can run locally.
- iOS uses the system Speech framework with on-device recognition required. If Siri & Dictation settings or language resources prevent recognition, typed commands remain usable. Download an English voice in Accessibility settings for spoken responses where needed.
- Command interpretation, financial calculations, and writes use the local ledger. Sync can upload resulting ledger changes under the existing sync settings. No microphone audio or voice history is sent with them. Optional recent command history is device-only and can be cleared in Voice settings.
- The widgets use the same route and access checks as the in-app entry. No financial details are included in Quick Voice widget snapshots.

## Local development

For a device with the current native development client, start `npx expo start --dev-client --localhost --port 8082`, forward the port with `adb -s <serial> reverse tcp:8082 tcp:8082`, and open the dev client. TypeScript and interface edits use Fast Refresh. Changes to the native speech bridge, widget registration or initial widget layouts require a local rebuild. Snapshot content published by the running app updates the installed widgets.

If Android native configuration changed, run `npx expo prebuild --platform android --no-install --no-clean` and rebuild the debug APK with the existing Gradle cache. On the Galaxy A56, use `-PreactNativeArchitectures=arm64-v8a` to restrict the build. Install with `adb -s <serial> install -r <path-to-debug-apk>`.

On a Mac with Xcode, run `npx expo run:ios --device`. Enable signing for both the app and WidgetKit extension and provision their shared App Group. Test speech, permission prompts, and widget links on a physical iPhone with English resources installed.

## Device regression checks

1. With the app closed, tap a Quick Voice widget. Repeat with the app running, then repeat with app lock active. The microphone should remain off until the app is in the foreground and unlocked.
2. With an offline speech model installed, turn on airplane mode. Ask a read-only question such as **How much did I spend this month?** Then try typed input and compare the results. On a debug client, keep the USB Metro connection available.
3. Use a test ledger to verify an expense preview, confirmation, and Undo. Repeat the same command immediately and check that only one transaction was posted. Test a transfer and check both account balances.
4. Deny microphone access and check that typed commands still work. Cancel a pending edit, then switch accounts or background the app. The pending command should clear. Enable Hide Balances and verify financial replies are blocked.
5. Verify the small and wide Android widgets and the small and medium iOS widgets in light and dark mode. Confirm they all launch the same screen.

## Language evaluation

Run the informal speech corpus in the Voice engine tests to verify previews, answers, and safe stops. Set `POCHETTE_VOICE_BENCHMARK=1` and run the following command to print timings, scores, and a post-GC Node heap reading.

```sh
node --expose-gc node_modules/jest/bin/jest.js __tests__/voiceEngine.test.ts --runInBand -t "informal speech corpus"
```

On the 29 synthetic examples, the previous parser returned 15 expected outcomes and the updated parser returned 29. A benchmark-only comparison using 1.5 KB of quantized character n-gram prototypes classified 19 of 29 correctly and assigned an intent to three requests marked for rejection. These cases exercise known wording improvements and safeguards. Device transcription quality, package size, and memory use require separate measurements. The minified JavaScript size increase for the changed engine modules is about 3.8 KB before compression.

The upstream [quantized ONNX MiniLM artifact](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/blob/main/onnx/model_qint8_arm64.onnx) lists 23 MB before adding the tokenizer or runtime. [TensorFlow Lite Model Maker](https://www.tensorflow.org/lite/models/modify/model_maker/text_classification) documents an average word embedding classifier under 1 MB for its example. A Pochette classifier would need labeled utterances and an independent device evaluation for accuracy, abstention, and runtime size. Neither model nor a native inference runtime is included.
