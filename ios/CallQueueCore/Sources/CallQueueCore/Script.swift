import Foundation

/// What the app says aloud. Kept short, because the user is waiting to talk.
public struct Script: Sendable {
    private let now: Date
    private let calendar: Calendar

    public init(now: Date, calendar: Calendar = .current) {
        self.now = now
        self.calendar = calendar
    }

    public func announcement(_ prospect: Prospect, in queue: CallQueue) -> String {
        var parts = ["Next prospect: " + sentence(who(prospect))]
        if let place = prospect.location.flatMap(city) { parts.append("In \(place).") }
        parts.append("Number ending in \(prospect.phone.e164.suffix(4).map(String.init).joined(separator: " ")).")
        if let last = queue.history(for: prospect.id).first { parts.append(recall(last)) }
        return parts.joined(separator: " ") + " Ready to call?"
    }

    public func about(_ prospect: Prospect, in queue: CallQueue) -> String {
        var parts = [sentence(who(prospect))]
        if let type = prospect.businessType { parts.append("\(type).") }
        if let notes = prospect.notes { parts.append(sentence(notes)) }
        let history = queue.history(for: prospect.id)
        parts += history.prefix(3).map(recall)
        if history.isEmpty { parts.append("You have not called them before.") }
        return parts.joined(separator: " ")
    }

    /// Reads back what was understood, so a mistake is heard straight away.
    public func saved(_ record: CallRecord) -> String {
        var parts = [record.outcome.label.lowercased()]
        if let date = record.followUpOn {
            switch record.outcome {
            case .meetingBooked: parts = ["meeting booked for \(spoken(date))"]
            case .callBack: parts = ["call back \(spoken(date))"]
            default: parts.append("follow up \(spoken(date))")
            }
        }
        if let date = record.emailOn { parts.append("email \(spoken(date))") }
        return "Saved. " + sentence(parts.joined(separator: ", "))
    }

    public func question(_ question: CallReport.Question) -> String {
        switch question {
        case .outcome: "How did it go?"
        case .details: "What did they say?"
        case .date: "When should I bring them back?"
        }
    }

    public func remaining(_ queue: CallQueue) -> String {
        let left = queue.upNext(at: now, calendar: calendar).count
        let made = queue.totals(on: now, calendar: calendar).calls
        return "\(count(left, "prospect")) left. \(count(made, "call")) made today."
    }

    public func summary(_ queue: CallQueue) -> String {
        let totals = queue.totals(on: now, calendar: calendar)
        let people = totals.conversations == 1 ? "1 person" : "\(totals.conversations) people"
        return "You made \(count(totals.calls, "call")) today, spoke to \(people), and booked "
            + "\(count(totals.meetings, "meeting"))."
    }

    public func spoken(_ date: Date) -> String {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.calendar = calendar
        format.timeZone = calendar.timeZone
        let start = calendar.startOfDay(for: date)
        let days = calendar.dateComponents(
            [.day], from: calendar.startOfDay(for: now), to: start).day ?? 0
        format.dateFormat = "EEEE, MMMM d"
        let day = [0: "today", 1: "tomorrow", -1: "yesterday"][days] ?? format.string(from: date)
        guard date != start else { return day }
        format.dateFormat = calendar.component(.minute, from: date) == 0 ? "h a" : "h:mm a"
        return "\(day) at \(format.string(from: date))"
    }

    private func who(_ prospect: Prospect) -> String {
        guard let contact = prospect.contact else { return "\(prospect.company). No contact name" }
        guard let title = prospect.title else { return "\(contact) at \(prospect.company)" }
        return "\(contact), \(title) at \(prospect.company)"
    }

    /// Only the city: street addresses are tedious to hear.
    private func city(_ location: String) -> String? {
        let parts = location.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        let province = parts.firstIndex {
            $0.range(of: #"^(Ontario|[A-Z]{2})\b"#, options: .regularExpression) != nil
        }
        let place = province.flatMap { $0 > 0 ? parts[$0 - 1] : nil } ?? location
        return place.contains(where: \.isNumber) ? nil : place
    }

    private func recall(_ record: CallRecord) -> String {
        let day = spoken(calendar.startOfDay(for: record.date))
        let what = record.wasPlaced ? "You called \(day)" : "Marked \(day)"
        return "\(what): " + sentence(record.note ?? record.outcome.label)
    }

    private func sentence(_ text: String) -> String {
        let short = text.count > 240 ? text.prefix(240) + "…" : text[...]
        return short.last.map { ".!?…".contains($0) } == true ? String(short) : short + "."
    }

    private func count(_ number: Int, _ noun: String) -> String {
        "\(number) \(noun)\(number == 1 ? "" : "s")"
    }
}
