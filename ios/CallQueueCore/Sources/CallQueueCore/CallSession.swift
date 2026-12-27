import Foundation

/// The calling loop: announce, call, ask what happened, save, announce the next. It decides what
/// to say and when to dial; the app does the talking, listening and dialling.
public struct CallSession: Codable, Equatable, Sendable {
    public enum Phase: String, Codable, Sendable {
        case idle
        /// A prospect was announced and waits for "call".
        case ready
        case calling
        /// The call is over and is not saved yet.
        case reporting
        case paused
    }

    public enum Action: Equatable, Sendable {
        case say(String)
        case dial(Prospect)
    }

    public var queue = CallQueue()
    public private(set) var phase = Phase.idle
    public private(set) var draft = CallReport()
    public private(set) var question: CallReport.Question?
    private var currentID: UUID?
    private var callStarted: Date?
    private var callDuration: TimeInterval?
    /// Prospects announced in this session, for "go back".
    private var visited: [UUID] = []

    public init() {}

    public var current: Prospect? { currentID.flatMap(queue.prospect) }

    // MARK: Session

    /// Starts or resumes. A call that was never reported is asked about first.
    public mutating func start(now: Date, calendar: Calendar = .current) -> [Action] {
        if callStarted != nil, let current {
            phase = .reporting
            return [.say("How did it go with \(name(current))?")]
        }
        if phase == .paused, let id = currentID { return announce(id, now, calendar) }
        visited = []
        return advance(now, calendar)
    }

    public mutating func hear(
        _ spoken: String, now: Date, calendar: Calendar = .current
    ) -> [Action] {
        guard phase == .ready || phase == .reporting else { return [] }
        let stage: VoiceCommand.Stage = phase == .ready ? .ready : .afterCall
        guard
            let command = VoiceCommand.parse(
                spoken, stage: stage, contact: current?.contact, now: now, calendar: calendar)
        else {
            guard phase == .reporting else { return [] }
            // The answer to "what did they say?" can be anything.
            if question == .details {
                return perform(.note(spoken), now: now, calendar: calendar)
            }
            return [ask(now, calendar)]
        }
        return perform(command, now: now, calendar: calendar)
    }

    public mutating func perform(
        _ command: VoiceCommand, now: Date, calendar: Calendar = .current
    ) -> [Action] {
        let script = Script(now: now, calendar: calendar)
        guard phase == .ready || phase == .reporting, let current else { return [] }
        let isReady = phase == .ready
        switch command {
        case .call:
            guard isReady else { return [ask(now, calendar)] }
            draft = CallReport()
            question = .outcome
            callStarted = now
            callDuration = nil
            if current.isPractice {
                phase = .reporting
                return [.say("Practice call, nothing was dialled. How did it go?")]
            }
            phase = .calling
            return [.dial(current)]
        case .next, .repeatDetails:
            if !isReady, command == .next { return [ask(now, calendar)] }
            return isReady ? announce(current.id, now, calendar)
                : [.say("How did it go with \(name(current))?")]
        case .skip:
            guard isReady else { return [ask(now, calendar)] }
            queue.skip(current.id, at: now)
            return advance(now, calendar)
        case .previous:
            guard isReady else { return [ask(now, calendar)] }
            guard visited.count > 1 else { return [.say("There is nobody before this one.")] }
            visited.removeLast()
            return announce(visited.removeLast(), now, calendar)
        case .about:
            return [.say(script.about(current, in: queue) + (isReady ? " Ready to call?" : ""))]
        case .remaining:
            return [.say(script.remaining(queue) + (isReady ? " Ready to call?" : ""))]
        case .undo:
            guard isReady, let record = queue.undo() else { return [.say("Nothing to undo.")] }
            guard record.wasPlaced, let prospect = queue.prospect(record.prospectID) else {
                return announce(record.prospectID, now, calendar)
            }
            currentID = prospect.id
            if visited.last != prospect.id { visited.removeLast() }
            phase = .reporting
            draft = CallReport()
            question = .outcome
            callStarted = record.date
            callDuration = record.duration
            return [.say("Undone. How did it go with \(name(prospect))?")]
        case .pause:
            phase = .paused
            return [.say("Paused.")]
        case .stop:
            // A call that was made is never dropped from the history.
            guard isReady else { return [.say("First, how did it go with \(name(current))?")] }
            finish()
            return [.say(script.summary(queue))]
        case .notPlaced:
            return isReady ? [] : callNotPlaced()
        case .note(let text):
            if isReady {
                queue.addNote(text, for: current.id)
                return [.say("Note added. Ready to call?")]
            }
            draft = draft.adding(CallReport(note: text))
            return settle(now, calendar)
        case .report(let report):
            if isReady {
                let record = queue.log(report, for: current.id, at: now, wasPlaced: false)
                return [.say(script.saved(record))] + advance(now, calendar)
            }
            draft = draft.adding(report)
            return settle(now, calendar)
        }
    }

    // MARK: The phone call

    public mutating func callEnded(
        duration: TimeInterval?, now: Date, calendar: Calendar = .current
    ) -> [Action] {
        guard phase == .calling else { return [] }
        phase = .reporting
        callDuration = duration
        return [ask(now, calendar)]
    }

    /// The call never left the phone, for example because its prompt was cancelled.
    public mutating func callNotPlaced() -> [Action] {
        guard phase == .calling || phase == .reporting, let current else { return [] }
        phase = .ready
        callStarted = nil
        draft = CallReport()
        question = nil
        return [.say("No call was logged for \(name(current)). Ready to call?")]
    }

    /// Clears the list, history and session.
    public mutating func eraseEverything() { self = CallSession() }

    public mutating func removePractice() {
        let wasPractice = current?.isPractice == true
        queue.removePractice()
        if wasPractice { finish() }
        visited.removeAll { queue.prospect($0) == nil }
    }

    // MARK: Steps

    /// Saves the call, or asks for what is still missing.
    private mutating func settle(_ now: Date, _ calendar: Calendar) -> [Action] {
        if let missing = draft.missing {
            question = missing
            return [ask(now, calendar)]
        }
        guard let currentID else { return [] }
        let record = queue.log(
            draft, for: currentID, at: callStarted ?? now, duration: callDuration)
        callStarted = nil
        draft = CallReport()
        question = nil
        return join([.say(Script(now: now, calendar: calendar).saved(record))]
            + advance(now, calendar))
    }

    private func ask(_ now: Date, _ calendar: Calendar) -> Action {
        .say(Script(now: now, calendar: calendar).question(question ?? .outcome))
    }

    private mutating func advance(_ now: Date, _ calendar: Calendar) -> [Action] {
        if let next = queue.upNext(at: now, calendar: calendar).first {
            return announce(next.id, now, calendar)
        }
        finish()
        return [.say("That is everyone for now. "
            + Script(now: now, calendar: calendar).summary(queue))]
    }

    private mutating func announce(_ id: UUID, _ now: Date, _ calendar: Calendar) -> [Action] {
        guard let prospect = queue.prospect(id) else { return [] }
        currentID = id
        phase = .ready
        if visited.last != id { visited.append(id) }
        return [.say(Script(now: now, calendar: calendar).announcement(prospect, in: queue))]
    }

    private mutating func finish() {
        phase = .idle
        currentID = nil
        callStarted = nil
    }

    private func name(_ prospect: Prospect) -> String { prospect.contact ?? prospect.company }

    /// One utterance sounds better than two with a gap.
    private func join(_ actions: [Action]) -> [Action] {
        [.say(actions.compactMap { if case .say(let text) = $0 { text } else { nil } }
            .joined(separator: " "))]
    }
}
