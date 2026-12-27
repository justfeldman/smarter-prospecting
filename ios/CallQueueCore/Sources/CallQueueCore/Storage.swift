import Foundation

/// Keeps the list, history and any unfinished call in one file on the phone.
public struct SessionFile: Sendable {
    public let url: URL
    public init(url: URL) { self.url = url }

    public func load() throws -> CallSession {
        guard FileManager.default.fileExists(atPath: url.path) else { return CallSession() }
        return try JSONDecoder().decode(CallSession.self, from: Data(contentsOf: url))
    }

    public func save(_ session: CallSession) throws {
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var options: Data.WritingOptions = .atomic
        #if os(iOS)
            // Encrypted until the phone is first unlocked, so Siri can still log a call later.
            options.insert(.completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try JSONEncoder().encode(session).write(to: url, options: options)
    }
}

public enum HistoryExport {
    /// The call history as CSV, newest first, for Excel.
    public static func csv(_ queue: CallQueue, calendar: Calendar = .current) -> String {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.calendar = calendar
        format.timeZone = calendar.timeZone
        func text(_ date: Date?, _ pattern: String) -> String {
            guard let date else { return "" }
            format.dateFormat = pattern
            return format.string(from: date)
        }
        var lines = [
            ["Date", "Time", "Company", "Contact", "Title", "Phone", "Outcome", "Follow up on",
                "Email on", "Seconds", "Note"]
        ]
        for record in queue.records.sorted(by: { $0.date > $1.date }) where record.wasPlaced {
            guard let prospect = queue.prospect(record.prospectID) else { continue }
            lines.append([
                text(record.date, "yyyy-MM-dd"), text(record.date, "HH:mm"), prospect.company,
                prospect.contact ?? "", prospect.title ?? "", prospect.phone.display,
                record.outcome.label, text(record.followUpOn, "yyyy-MM-dd"),
                text(record.emailOn, "yyyy-MM-dd"), record.duration.map { String(Int($0)) } ?? "", record.note ?? "",
            ])
        }
        return "\u{FEFF}" + lines.map { $0.map(escape).joined(separator: ",") }
            .joined(separator: "\r\n") + "\r\n"
    }

    private static func escape(_ text: String) -> String {
        // A leading = + - or @ would run as a formula when Excel opens the file.
        let safe = text.first.map { "=+-@".contains($0) } == true ? "'" + text : text
        return "\"" + safe.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }
}
