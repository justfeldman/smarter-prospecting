import Foundation

/// The list, the call history, and the rule for who comes next. Status is always worked out from
/// the history, so undoing a call restores everything.
public struct CallQueue: Codable, Equatable, Sendable {
    public private(set) var prospects: [Prospect] = []
    public private(set) var records: [CallRecord] = []
    /// Prospects skipped today go to the back of the line until tomorrow.
    private var skipped: [UUID: Date] = [:]

    public static let maximumAttempts = 4

    public init() {}

    public enum Status: Equatable, Sendable {
        case new
        case retry(attempts: Int, on: Date)
        case callBack(on: Date)
        /// Talked to them and no next call is set. Waits in follow-ups, not in the queue.
        case open
        case meeting(on: Date?)
        case closed(Outcome)
    }

    // MARK: List

    /// Adds prospects not already in the list and returns how many were added.
    @discardableResult
    public mutating func add(_ incoming: [Prospect]) -> Int {
        var known = Set(prospects.map(Self.key))
        let blocked = blockedNumbers
        let fresh = incoming.filter {
            !blocked.contains($0.phone.e164) && known.insert(Self.key($0)).inserted
        }
        prospects += fresh
        return fresh.count
    }

    private static func key(_ prospect: Prospect) -> String {
        prospect.company.lowercased().filter { $0.isLetter || $0.isNumber } + prospect.phone.e164
    }

    /// Numbers marked "do not call" or "wrong number", under any company name.
    private var blockedNumbers: Set<String> {
        let ids = Set(
            records.filter { $0.outcome == .doNotCall || $0.outcome == .wrongNumber }
                .map(\.prospectID))
        return Set(prospects.filter { ids.contains($0.id) }.map(\.phone.e164))
    }

    public mutating func removePractice() {
        let ids = Set(prospects.filter(\.isPractice).map(\.id))
        prospects.removeAll { ids.contains($0.id) }
        records.removeAll { ids.contains($0.prospectID) }
    }

    public mutating func setContactIdentifier(_ identifier: String, for id: UUID) {
        guard let index = prospects.firstIndex(where: { $0.id == id }) else { return }
        prospects[index].contactIdentifier = identifier
    }

    public func prospect(_ id: UUID) -> Prospect? { prospects.first { $0.id == id } }

    public func history(for id: UUID) -> [CallRecord] {
        records.filter { $0.prospectID == id }.sorted { $0.date > $1.date }
    }

    // MARK: Order

    public func status(of id: UUID, calendar: Calendar = .current) -> Status {
        let calls = history(for: id)
        guard let last = calls.first else { return .new }
        if last.outcome == .doNotCall || last.outcome == .wrongNumber {
            return .closed(last.outcome)
        }
        if last.outcome == .meetingBooked { return .meeting(on: last.followUpOn) }
        // A date the user gave always wins, even "not interested, try again in March".
        if let date = last.followUpOn { return .callBack(on: date) }
        switch last.outcome {
        case .notInterested: return .closed(.notInterested)
        case .noAnswer, .voicemail:
            let misses = calls.prefix {
                ($0.outcome == .noAnswer || $0.outcome == .voicemail) && $0.followUpOn == nil
            }
            // An agreed call back stays agreed when nobody picks up, so it is never dropped.
            let promised = calls.dropFirst(misses.count).first?.followUpOn != nil
            if misses.count >= Self.maximumAttempts, !promised { return .closed(last.outcome) }
            let next = calendar.date(
                byAdding: .day, value: 1, to: calendar.startOfDay(for: last.date))
            return .retry(attempts: misses.count, on: next ?? last.date)
        default: return .open
        }
    }

    /// Due call backs first, then companies never called, then people who did not pick up before.
    public func upNext(at now: Date, calendar: Calendar = .current) -> [Prospect] {
        let today = calendar.startOfDay(for: now)
        var due: [(Date, Prospect)] = []
        var fresh: [Prospect] = []
        var retries: [(Date, Prospect)] = []
        var later: [Prospect] = []
        let blocked = blockedNumbers
        for prospect in prospects where !blocked.contains(prospect.phone.e164) {
            let status = status(of: prospect.id, calendar: calendar)
            let isDue: Bool =
                switch status {
                case .new: true
                case .retry(_, let date), .callBack(let date): date <= now
                case .open, .meeting, .closed: false
                }
            guard isDue else { continue }
            if let date = skipped[prospect.id], calendar.startOfDay(for: date) == today {
                later.append(prospect)
                continue
            }
            switch status {
            case .callBack(let date): due.append((date, prospect))
            case .retry(_, let date): retries.append((date, prospect))
            default: fresh.append(prospect)
            }
        }
        later.sort { (skipped[$0.id] ?? now) < (skipped[$1.id] ?? now) }
        return due.sorted { $0.0 < $1.0 }.map(\.1) + fresh
            + retries.sorted { $0.0 < $1.0 }.map(\.1) + later
    }

    public mutating func skip(_ id: UUID, at now: Date) { skipped[id] = now }

    // MARK: Outcomes

    @discardableResult
    public mutating func log(
        _ report: CallReport, for id: UUID, at date: Date, duration: TimeInterval? = nil,
        wasPlaced: Bool = true
    ) -> CallRecord {
        let record = CallRecord(
            id: UUID(), prospectID: id, date: date, wasPlaced: wasPlaced, duration: duration,
            outcome: report.outcome ?? .spoke, followUpOn: report.followUpOn,
            emailOn: report.emailOn, emailSent: false, note: report.note)
        records.append(record)
        return record
    }

    /// Removes the last logged call and returns it.
    @discardableResult
    public mutating func undo() -> CallRecord? { records.popLast() }

    /// Adds to the latest call, or to the prospect when there has been none.
    public mutating func addNote(_ text: String, for id: UUID) {
        func joined(_ old: String?) -> String { [old, text].compactMap { $0 }.joined(separator: " ") }
        if let last = history(for: id).first,
            let index = records.firstIndex(where: { $0.id == last.id })
        {
            records[index].note = joined(records[index].note)
        } else if let index = prospects.firstIndex(where: { $0.id == id }) {
            prospects[index].notes = joined(prospects[index].notes)
        }
    }

    public mutating func setEmailSent(_ sent: Bool, for recordID: UUID) {
        guard let index = records.firstIndex(where: { $0.id == recordID }) else { return }
        records[index].emailSent = sent
    }

    // MARK: Follow-ups and totals

    public enum FollowUpKind: Sendable { case call, meeting, noDate }

    public struct FollowUp: Identifiable, Sendable {
        public let prospect: Prospect
        public let kind: FollowUpKind
        public let date: Date?
        public var id: UUID { prospect.id }
    }

    /// Promised calls, meetings, and conversations with no next step yet. Dated ones first.
    public func followUps(calendar: Calendar = .current) -> [FollowUp] {
        prospects.compactMap { prospect -> FollowUp? in
            switch status(of: prospect.id, calendar: calendar) {
            case .callBack(let date): FollowUp(prospect: prospect, kind: .call, date: date)
            case .meeting(let date): FollowUp(prospect: prospect, kind: .meeting, date: date)
            case .open: FollowUp(prospect: prospect, kind: .noDate, date: nil)
            default: nil
            }
        }.sorted { ($0.date ?? .distantFuture) < ($1.date ?? .distantFuture) }
    }

    /// Emails promised and not yet marked as sent, soonest first.
    public func emailsToSend() -> [(prospect: Prospect, record: CallRecord, due: Date)] {
        records.compactMap { record in
            guard !record.emailSent, let due = record.emailOn,
                let prospect = prospect(record.prospectID)
            else { return nil }
            return (prospect, record, due)
        }.sorted { $0.due < $1.due }
    }

    public struct Totals: Equatable, Sendable {
        public var calls = 0
        public var conversations = 0
        public var interested = 0
        public var meetings = 0
    }

    public func totals(on day: Date, calendar: Calendar = .current) -> Totals {
        var totals = Totals()
        for record in records
        where record.wasPlaced && calendar.isDate(record.date, inSameDayAs: day) {
            totals.calls += 1
            if record.outcome.isConversation { totals.conversations += 1 }
            if record.outcome == .interested { totals.interested += 1 }
            if record.outcome == .meetingBooked { totals.meetings += 1 }
        }
        return totals
    }
}
