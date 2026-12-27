import CallQueueCore
import SwiftUI

/// Connects the calling session to the phone: saves it, speaks, listens and dials.
@MainActor @Observable
final class Caller {
    static let shared = Caller()

    private(set) var session = CallSession()
    private(set) var lastSpoken = ""
    var problem: String?
    var showsProblem = false

    let voice = Voice()
    private let phone = PhoneMonitor()
    private let file: SessionFile
    /// False when the saved file could not be read, so it is never overwritten.
    private var canSave = true
    private var leftApp = false

    private init() {
        #if DEBUG
            let isTest = CommandLine.arguments.contains("-uiTest")
        #else
            let isTest = false
        #endif
        let folder = isTest ? URL.temporaryDirectory : URL.applicationSupportDirectory
        file = SessionFile(url: folder.appending(path: "NextCall/session.json"))
        if isTest {
            try? FileManager.default.removeItem(at: file.url)
            voice.isEnabled = false
        }
        do {
            session = try file.load()
        } catch {
            canSave = false
            report("Your saved list could not be opened. Nothing was deleted, and nothing new will "
                + "be saved. Restart the phone and open the app again.")
        }
        voice.onHeard = { [weak self] text in self?.hear(text) }
        voice.onProblem = { [weak self] text in self?.report(text) }
        phone.onEnd = { [weak self] duration in
            guard UIApplication.shared.applicationState == .active else { return }
            self?.finishCall(duration: duration)
        }
    }

    // MARK: Session

    func start() {
        Task {
            await voice.askPermission()
            run { $0.start(now: .now) }
        }
    }

    func hear(_ text: String) { run { $0.hear(text, now: .now) } }

    func perform(_ command: VoiceCommand) { run { $0.perform(command, now: .now) } }

    func log(_ report: CallReport) { perform(.report(report)) }

    /// Changes the list or history without speaking.
    func edit(_ change: (inout CallSession) -> Void) {
        change(&session)
        save()
        if session.phase == .idle { voice.stop() }
    }

    /// For Siri, which speaks the text itself. Returns nil when there is nothing to say.
    func answerSiri(_ change: (inout CallSession) -> [CallSession.Action]) -> String {
        voice.stop()
        let actions = change(&session)
        save()
        lastSpoken = speech(actions)
        return lastSpoken
    }

    private func run(_ change: (inout CallSession) -> [CallSession.Action]) {
        let actions = change(&session)
        save()
        UIApplication.shared.isIdleTimerDisabled = [.ready, .reporting].contains(session.phase)
        for case .dial(let prospect) in actions { return dial(prospect) }
        let text = speech(actions)
        let listens = session.phase == .ready || session.phase == .reporting
        if !text.isEmpty {
            lastSpoken = text
            voice.say(text, thenListen: listens, isReporting: session.phase == .reporting)
        } else if listens {
            voice.listen(isReporting: session.phase == .reporting)
        } else {
            voice.stop()
        }
    }

    private func speech(_ actions: [CallSession.Action]) -> String {
        actions.compactMap { if case .say(let text) = $0 { text } else { nil } }
            .joined(separator: " ")
    }

    // MARK: Phone

    private func dial(_ prospect: Prospect) {
        voice.stop()
        phone.reset()
        leftApp = false
        guard let url = prospect.phone.dialURL else { return callNotPlaced() }
        UIApplication.shared.open(url) { opened in
            Task { @MainActor in
                if !opened { self.callNotPlaced() }
            }
        }
    }

    private func callNotPlaced() { run { $0.callNotPlaced() } }

    func finishCall(duration: TimeInterval? = nil) {
        run { $0.callEnded(duration: duration ?? phone.duration, now: .now) }
    }

    func sceneChanged(to phase: ScenePhase) {
        switch phase {
        case .background:
            leftApp = true
            voice.stop()
        case .active:
            // Give the phone a moment to report whether a call is still going on.
            Task {
                try? await Task.sleep(for: .seconds(1))
                returned()
            }
        default: break
        }
    }

    private func returned() {
        // The app is active for a moment between the call prompt and the call itself.
        guard UIApplication.shared.applicationState == .active else { return }
        switch session.phase {
        case .calling:
            guard !phone.isOnCall else { return }
            if leftApp || phone.sawCall { finishCall() } else { callNotPlaced() }
        case .ready, .reporting:
            if leftApp, !phone.isOnCall { voice.listen(isReporting: session.phase == .reporting) }
        default: break
        }
        leftApp = false
    }

    // MARK: Storage

    private func save() {
        guard canSave else { return }
        do {
            try file.save(session)
        } catch {
            report("The last change could not be saved. Check that the iPhone has free storage.")
        }
    }

    func report(_ text: String) {
        problem = text
        showsProblem = true
    }
}
