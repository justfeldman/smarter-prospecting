import AppIntents
import CallQueueCore

// Siri and Shortcuts. These work with the phone locked in a pocket or from CarPlay's Siri.

struct StartCallingIntent: AppIntent {
    static let title: LocalizedStringResource = "Start Calling"
    static let description = IntentDescription("Opens the app and announces the next prospect.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        Caller.shared.start()
        return .result()
    }
}

struct NextProspectIntent: AppIntent {
    static let title: LocalizedStringResource = "Who Is Next"
    static let description = IntentDescription("Says who the next prospect is.")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = Caller.shared.answerSiri { $0.start(now: .now) }
        return .result(dialog: "\(text)")
    }
}

struct NextNumberIntent: AppIntent {
    static let title: LocalizedStringResource = "Get Next Phone Number"
    static let description = IntentDescription(
        "Gives the next prospect's number to the Call action and marks the call as started.")

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        var number: String?
        let text = Caller.shared.answerSiri { session in
            if session.phase != .ready { _ = session.start(now: .now) }
            let actions = session.perform(.call, now: .now)
            for case .dial(let prospect) in actions { number = prospect.phone.e164 }
            return actions
        }
        guard let number else { throw IntentProblem.nothingToDial(text) }
        return .result(value: number)
    }
}

struct LogCallIntent: AppIntent {
    static let title: LocalizedStringResource = "Log Call"
    static let description = IntentDescription(
        "Saves what happened on the last call, then says who is next.")

    @Parameter(title: "What happened", requestValueDialog: "How did it go?")
    var whatHappened: String

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = Caller.shared.answerSiri { session in
            if session.phase == .calling {
                _ = session.callEnded(duration: nil, now: .now)
            } else if session.phase != .reporting {
                return [.say("There is no call to log.")]
            }
            return session.hear(whatHappened, now: .now)
        }
        // Something is still missing, such as the date to call back.
        if Caller.shared.session.phase == .reporting {
            throw $whatHappened.needsValueError("\(text)")
        }
        return .result(dialog: "\(text)")
    }
}

struct RemainingIntent: AppIntent {
    static let title: LocalizedStringResource = "Calls Left Today"
    static let description = IntentDescription("Says how many prospects are left.")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        .result(dialog: "\(Script(now: .now).remaining(Caller.shared.session.queue))")
    }
}

enum IntentProblem: Error, CustomLocalizedStringResourceConvertible {
    case nothingToDial(String)

    var localizedStringResource: LocalizedStringResource {
        switch self {
        case .nothingToDial(let reason): "\(reason)"
        }
    }
}

struct NextCallShortcuts: AppShortcutsProvider {
    // Siri needs the app's name in every phrase.
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: StartCallingIntent(),
            phrases: ["Start \(.applicationName)", "Start calling with \(.applicationName)"],
            shortTitle: "Start Calling", systemImageName: "phone.fill")
        AppShortcut(
            intent: NextProspectIntent(),
            phrases: ["Who is next in \(.applicationName)"],
            shortTitle: "Who Is Next", systemImageName: "person.fill")
        AppShortcut(
            intent: LogCallIntent(),
            phrases: ["Log my \(.applicationName)", "Log a call in \(.applicationName)"],
            shortTitle: "Log Call", systemImageName: "checkmark.circle.fill")
        AppShortcut(
            intent: RemainingIntent(),
            phrases: ["How many left in \(.applicationName)"],
            shortTitle: "Calls Left", systemImageName: "number")
    }
}
