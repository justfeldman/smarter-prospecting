import AVFoundation
import Observation
import Speech

/// Speaks, then listens for one sentence at a time. Speech is recognised on the iPhone only;
/// where the phone cannot do that, the buttons and Siri still work.
@MainActor @Observable
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    private(set) var isListening = false
    private(set) var heard = ""
    var isEnabled = true

    @ObservationIgnored var onHeard: ((String) -> Void)?
    @ObservationIgnored var onProblem: ((String) -> Void)?
    @ObservationIgnored private let synthesizer = AVSpeechSynthesizer()
    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private let recognizer = SFSpeechRecognizer(
        locale: Locale(identifier: "en-CA")) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    @ObservationIgnored private var request: SFSpeechAudioBufferRecognitionRequest?
    @ObservationIgnored private var task: SFSpeechRecognitionTask?
    @ObservationIgnored private var silence: Task<Void, Never>?
    @ObservationIgnored private var current: AVSpeechUtterance?
    @ObservationIgnored private var listensAfterSpeaking = false
    @ObservationIgnored private var isReporting = false
    /// Counts listening turns, so a late result from an earlier one is ignored.
    @ObservationIgnored private var turn = 0

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    func askPermission() async {
        guard isEnabled else { return }
        let speech = await Self.requestSpeech()
        let microphone = await AVAudioApplication.requestRecordPermission()
        if !speech || !microphone {
            isEnabled = false
            onProblem?("Voice commands are off. Allow the microphone and speech recognition for "
                + "NextCall in Settings. The buttons still work.")
        } else if recognizer?.supportsOnDeviceRecognition != true {
            isEnabled = false
            onProblem?("This iPhone cannot recognise speech without sending it to Apple, so voice "
                + "commands are off. In Settings, General, Keyboard, turn on Dictation for English, "
                + "then open the app again.")
        }
    }

    private nonisolated static func requestSpeech() async -> Bool {
        await withCheckedContinuation { result in
            SFSpeechRecognizer.requestAuthorization { result.resume(returning: $0 == .authorized) }
        }
    }

    // MARK: Speaking

    func say(_ text: String, thenListen: Bool, isReporting: Bool) {
        stopListening()
        listensAfterSpeaking = thenListen
        self.isReporting = isReporting
        guard isEnabled, activate() else { return }
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-CA")
            ?? AVSpeechSynthesisVoice(language: "en-US")
        current = utterance
        synthesizer.stopSpeaking(at: .immediate)
        synthesizer.speak(utterance)
    }

    /// Stops talking and listens now.
    func interrupt() {
        current = nil
        synthesizer.stopSpeaking(at: .immediate)
        listen(isReporting: isReporting)
    }

    func stop() {
        current = nil
        listensAfterSpeaking = false
        synthesizer.stopSpeaking(at: .immediate)
        stopListening()
        // Hands the speaker and microphone back before a phone call.
        try? AVAudioSession.sharedInstance().setActive(
            false, options: .notifyOthersOnDeactivation)
    }

    nonisolated func speechSynthesizer(
        _ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance
    ) {
        let id = ObjectIdentifier(utterance)
        Task { @MainActor in
            guard let current, ObjectIdentifier(current) == id else { return }
            self.current = nil
            if listensAfterSpeaking { listen(isReporting: isReporting) } else { stop() }
        }
    }

    // MARK: Listening

    func listen(isReporting: Bool) {
        self.isReporting = isReporting
        stopListening()
        guard isEnabled, current == nil, let recognizer, recognizer.isAvailable, activate()
        else { return }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        request.addsPunctuation = true
        request.contextualStrings = [
            "call", "no answer", "left voicemail", "not interested", "call back", "meeting booked",
            "wrong number", "do not call", "skip", "go back", "how many left", "next call",
        ]
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { return }
        Self.tap(input, format: format, into: request)
        engine.prepare()
        do {
            try engine.start()
        } catch {
            input.removeTap(onBus: 0)
            onProblem?("The microphone could not start. The buttons still work.")
            return
        }
        self.request = request
        isListening = true
        heard = ""
        turn += 1
        task = Self.recognise(request, with: recognizer) { [weak self, turn] text, isFinished in
            self?.received(text, isFinished: isFinished, turn: turn)
        }
    }

    // Audio and recognition call back on their own threads, so these stay off the main actor.
    private nonisolated static func tap(
        _ input: AVAudioInputNode, format: AVAudioFormat,
        into request: SFSpeechAudioBufferRecognitionRequest
    ) {
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }
    }

    private nonisolated static func recognise(
        _ request: SFSpeechAudioBufferRecognitionRequest, with recognizer: SFSpeechRecognizer,
        onResult: @escaping @MainActor (String?, Bool) -> Void
    ) -> SFSpeechRecognitionTask {
        recognizer.recognitionTask(with: request) { result, error in
            let text = result?.bestTranscription.formattedString
            let isFinished = error != nil || result?.isFinal == true
            Task { @MainActor in onResult(text, isFinished) }
        }
    }

    private func received(_ text: String?, isFinished: Bool, turn: Int) {
        guard turn == self.turn, isListening else { return }
        if let text, !text.isEmpty { heard = text }
        silence?.cancel()
        if isFinished, heard.isEmpty {
            // Nobody spoke. Keep the microphone open for the next command.
            silence = Task {
                try? await Task.sleep(for: .milliseconds(400))
                if !Task.isCancelled { listen(isReporting: isReporting) }
            }
            return
        }
        guard !heard.isEmpty else { return }
        // People pause for breath while describing a call, so wait longer then.
        let wait = isFinished ? 0 : isReporting ? 1.8 : 0.9
        silence = Task {
            try? await Task.sleep(for: .seconds(wait))
            guard !Task.isCancelled else { return }
            let said = heard
            stopListening()
            heard = said
            onHeard?(said)
        }
    }

    private func stopListening() {
        turn += 1
        silence?.cancel()
        silence = nil
        guard isListening else { return }
        isListening = false
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
    }

    private func activate() -> Bool {
        let audio = AVAudioSession.sharedInstance()
        do {
            try audio.setCategory(
                .playAndRecord, mode: .default,
                options: [.duckOthers, .defaultToSpeaker, .allowBluetooth])
            try audio.setActive(true)
            return true
        } catch {
            // Usually a phone call still has the audio. The screen shows the same information.
            return false
        }
    }
}
