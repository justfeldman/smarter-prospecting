import Foundation

public enum VoiceCommand: Equatable, Sendable {
    case call, next, skip, previous, repeatDetails, about, remaining, undo, pause, stop
    /// The call never went out, so there is nothing to log.
    case notPlaced
    case note(String)
    case report(CallReport)

    public enum Stage: Sendable {
        /// A prospect has been announced and not called.
        case ready
        /// The call is over. Everything said is about that call.
        case afterCall
    }

    /// Returns nil for anything not clearly understood, so a stray sentence never places a call.
    public static func parse(
        _ spoken: String, stage: Stage, contact: String? = nil, now: Date,
        calendar: Calendar = .current
    ) -> VoiceCommand? {
        let phrase = Phrase(spoken)
        let text = phrase.words.filter { !["ok", "okay", "please", "hey", "um", "uh"].contains($0) }
            .joined(separator: " ")
        guard !text.isEmpty else { return nil }
        if let command = exact[text] { return command }

        if let range = spoken.range(
            of: #"^\s*(please )?(add|make|take) (a |another )?note( that)?[\s:,.]*"#,
            options: [.regularExpression, .caseInsensitive])
        {
            let note = String(spoken[range.upperBound...]).trimmingCharacters(in: .whitespaces)
            if !note.isEmpty { return .note(note) }
        }

        let report = SentenceReader(phrase, spoken: spoken, now: now, calendar: calendar).report()
        switch stage {
        case .ready:
            if calls.contains(text) || names(text, contact) { return .call }
            // Without a call, only a clear decision about this prospect counts.
            switch report.outcome {
            case .doNotCall, .wrongNumber: return .report(report)
            case .callBack where report.followUpOn != nil: return .report(report)
            default: return nil
            }
        case .afterCall:
            if ["cancel", "cancel that", "cancel the call", "i didnt call", "call didnt go through",
                "the call didnt go through", "it didnt go through"].contains(text)
            {
                return .notPlaced
            }
            // Keep any full sentence as a note, even when no outcome was recognised in it.
            let isEmpty = report.outcome == nil && report.followUpOn == nil
            if isEmpty, phrase.words.count < 4 { return nil }
            return .report(report)
        }
    }

    private static let calls: Set = [
        "call", "call now", "call them", "call him", "call her", "call them now", "dial",
        "yes", "yes call", "ready", "place the call", "make the call", "go ahead",
    ]

    /// "Next call" never dials and never skips: the app has already moved on, so it repeats who
    /// is up. Guessing either way would call or lose the wrong person.
    private static let exact: [String: VoiceCommand] = {
        let phrases: [(VoiceCommand, [String])] = [
            (.next, ["next", "next call", "next one", "next prospect", "whos next"]),
            (.skip, ["skip", "skip this one", "skip them", "skip prospect"]),
            (.previous, ["go back", "back", "previous", "previous prospect"]),
            (.repeatDetails, ["repeat", "repeat that", "repeat prospect", "say that again"]),
            (.about, ["tell me about them", "tell me about him", "tell me about her",
                "tell me more", "read my notes", "read the notes", "who are they"]),
            (.remaining, ["how many left", "how many are left", "how many calls left",
                "how many more"]),
            (.undo, ["undo", "undo that", "that was wrong", "thats wrong", "scratch that"]),
            (.pause, ["pause", "pause calling", "pause the session", "stop listening"]),
            (.stop, ["stop", "stop calling", "im done", "end session", "finish", "thats it"]),
        ]
        return Dictionary(uniqueKeysWithValues: phrases.flatMap { command, texts in
            texts.map { ($0, command) }
        })
    }()

    /// "Call Sarah" counts only when Sarah is the person on screen.
    private static func names(_ text: String, _ contact: String?) -> Bool {
        guard let contact, text.hasPrefix("call ") else { return false }
        let known = Set(Phrase(contact).words)
        let said = text.split(separator: " ").dropFirst().map(String.init)
        return !said.isEmpty && said.allSatisfy(known.contains)
    }
}

/// Spoken text in lower case, without punctuation, with dates in one consistent order.
struct Phrase {
    let text: String
    let words: [String]

    init(_ spoken: String) {
        let weekday = "(\(SpokenDate.weekdays.joined(separator: "|")))"
        let month = "(\(SpokenDate.months.joined(separator: "|")))"
        var text = spoken.lowercased()
        for (pattern, replacement) in [
            ("['’]", ""), ("[^\\p{L}\\p{N} ]", " "), (" +", " "), ("\\b([ap]) m\\b", "$1m"),
            ("\\b(\\d)(am|pm)\\b", "$1 $2"), ("\\be mail", "email"),
            ("\\ba couple( of)?\\b", "two"),
            ("\\bnext week( on)? \(weekday)", "next $2"),
            ("\\b\(weekday)( of)? next week\\b", "next $1"),
            ("\\ba week from \(weekday)", "weekfrom $1"),
            ("\\b(the )?(\\d{1,2})(st|nd|rd|th)( of)? \(month)", "$5 $2"),
        ] {
            text = text.replacingOccurrences(
                of: pattern, with: replacement, options: .regularExpression)
        }
        words = text.split(separator: " ").map(String.init)
        self.text = words.joined(separator: " ")
    }

    func has(_ pattern: String) -> Bool { !positions(pattern).isEmpty }

    /// The index of the last word of each match.
    func positions(_ pattern: String) -> [Int] {
        guard let regex = try? NSRegularExpression(pattern: "\\b(?:\(pattern))\\b") else { return [] }
        return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap {
            Range($0.range, in: text).map { match in
                text[..<match.upperBound].split(separator: " ").count - 1
            }
        }
    }
}

/// Finds the outcome, follow-up, email and note in one spoken sentence. Fixed rules, no AI: the
/// app reads back what it saved, and "undo" takes it back.
struct SentenceReader {
    private let phrase: Phrase
    private let spoken: String
    private let now: Date
    private let calendar: Calendar

    init(_ phrase: Phrase, spoken: String, now: Date, calendar: Calendar) {
        self.phrase = phrase
        self.spoken = spoken
        self.now = now
        self.calendar = calendar
    }

    private static let negation =
        "(?:not|no|never|isnt|arent|wasnt|werent|dont|doesnt|didnt|couldnt|cant|wont|havent|no longer)"
    private static let filler = "(?: (?!but\\b|and\\b|however\\b)\\w+){0,2}"

    private static let meeting =
        "(?:meeting|demo|appointment)(?: is| was)? (?:booked|scheduled|set|confirmed)"
        + "|(?:booked|scheduled|set|set up|arranged|confirmed)\(filler)"
        + " (?:meeting|demo|appointment)"
    private static let email =
        "(?:send|sending)(?: \\w+){0,3} email|email (?:them|him|her|over|info|information|details)"
        + "|(?:wants?|wanted|asked for|asked me for|needs?) (?:an|the|a follow up) email"
        + "|follow up (?:by|with an|via) email"
    private static let followUp =
        "(?:call|phone|ring|try)(?: \\w+)? (?:back|again)|callback|call (?:her|him|them|me|us)"
        + "|(?:call|try) (?=on |in |next |tomorrow|the |\(SpokenDate.weekdays.joined(separator: "|")))"
        + "|call(?: \\w+){0,2} (?:before|until|till|after)|follow(?:ing)? up|followup"
        + "|check back|check in|touch base|reach out|circle back"
        + "|(?:book|schedule)(?: \\w+){0,2} (?:meeting|demo|appointment)"

    func report() -> CallReport {
        let dates = SpokenDate.mentions(in: phrase.words, now: now, calendar: calendar)
        let emails = phrase.has("\(Self.negation) (?:need to )?(?:send|email)")
            ? [] : phrase.positions(Self.email)
        let meetings = phrase.has("\(Self.negation)\(Self.filler) (?:\(Self.meeting))|"
            + "(?:meeting|demo|appointment) (?:not|wasnt|isnt)") ? [] : phrase.positions(Self.meeting)
        let calls = phrase.positions(Self.followUp).filter { !emails.contains($0) }
            .filter { index in !emails.contains { $0 > index && $0 <= index + 3 } }

        // Each date belongs to the action said before it; failing that, to the one after it.
        let actions = (emails.map { ($0, 0) } + meetings.map { ($0, 1) } + calls.map { ($0, 2) })
            .sorted { $0.0 < $1.0 }
        var chosen: [Int: Date] = [:]
        var early: [Int: Date] = [:]
        for (index, date) in dates {
            if let action = actions.last(where: { $0.0 <= index }) {
                chosen[action.1] = chosen[action.1] ?? date
            } else if let action = actions.first {
                early[action.1] = early[action.1] ?? date
            }
        }
        chosen.merge(early) { said, _ in said }

        let outcome = outcome(hasMeeting: !meetings.isEmpty, hasFollowUp: !calls.isEmpty)
            ?? (emails.isEmpty ? nil : .spoke)
        var date = outcome == .meetingBooked ? chosen[1] : chosen[2]
        // "Interested, next Friday" names no action, so the date can only be the next call.
        if date == nil, actions.isEmpty { date = dates.first?.1 }
        if outcome == .doNotCall || outcome == .wrongNumber { date = nil }
        let send = emails.isEmpty || outcome == .doNotCall
            ? nil : calendar.startOfDay(for: chosen[0] ?? now)
        return CallReport(
            outcome: outcome, followUpOn: date, emailOn: send, note: note)
    }

    private func outcome(hasMeeting: Bool, hasFollowUp: Bool) -> Outcome? {
        let no = Self.negation + Self.filler
        let later = "(?! (?:\\w+ ){0,2}(?:before|until|till|today|this week))"
        if phrase.has("(?:do not|dont|never|not to|stop)(?: ever)? (?:call|calling|contact|contacting)\(later)"
            + "|(?:take|remove) (?:them|him|her|me|us)(?: off| from)")
        {
            return .doNotCall
        }
        if phrase.has("wrong number|(?:number|line)(?: is| was)? (?:wrong|disconnected|dead|invalid)"
            + "|out of service|not in service")
        {
            return .wrongNumber
        }
        if hasMeeting { return .meetingBooked }
        if phrase.has("but (?:\\w+ )?interested") { return .interested }
        if phrase.has("\(no) interested|uninterested|no interest|\(no) interest") {
            return .notInterested
        }
        if phrase.has("interested") { return .interested }
        let voicemail = "voicemail|voice mail|left(?: \\w+){0,2} message"
        if phrase.has(voicemail) {
            return phrase.has("\(no) (?:voicemail|voice mail|message)") ? .noAnswer : .voicemail
        }
        if phrase.has("no answer|(?:no one|nobody) (?:answered|picked up)"
            + "|(?:didnt|did not) (?:answer|pick up)|no pickup")
        {
            return .noAnswer
        }
        if hasFollowUp { return .callBack }
        return phrase.has("spoke|talked|chatted") ? .spoke : nil
    }

    /// The user's words, unless they only repeat what the other fields already say.
    private var note: String? {
        let known = Self.commandWords.union(SpokenDate.vocabulary)
        guard phrase.words.contains(where: { !known.contains($0) && Int($0) == nil }) else {
            return nil
        }
        return spoken.replacingOccurrences(
            of: #"[\s,.]*\b(and )?next( call| one| prospect)?[\s.!]*$"#, with: "",
            options: [.regularExpression, .caseInsensitive]
        ).trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
    }

    private static let commandWords: Set<String> = Set(
        """
        no one nobody picked answer answered got will didnt did not pick up left leave voicemail voice mail message spoke \
        spoken talked to with them him her they he she theyre hes shes is isnt was wasnt \
        interested call callback back again try follow followup send an email meeting demo booked \
        book scheduled set wrong number do dont never and then but it i me please ok okay
        """.split(separator: " ").map(String.init))
}
