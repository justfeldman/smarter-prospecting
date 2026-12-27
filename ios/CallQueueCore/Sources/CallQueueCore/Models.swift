import Foundation

public struct Prospect: Codable, Identifiable, Equatable, Sendable {
    public var id: UUID
    public var company: String
    public var contact: String?
    public var title: String?
    public var phone: PhoneNumber
    public var email: String?
    public var businessType: String?
    public var location: String?
    public var notes: String?
    /// Practice companies are fictional. The app never dials them.
    public var isPractice: Bool
    /// Set once the prospect has been added to the phone's contacts.
    public var contactIdentifier: String?

    public init(
        id: UUID = UUID(), company: String, contact: String? = nil, title: String? = nil,
        phone: PhoneNumber, email: String? = nil, businessType: String? = nil,
        location: String? = nil, notes: String? = nil, isPractice: Bool = false,
        contactIdentifier: String? = nil
    ) {
        self.id = id
        self.company = company
        self.contact = contact
        self.title = title
        self.phone = phone
        self.email = email
        self.businessType = businessType
        self.location = location
        self.notes = notes
        self.isPractice = isPractice
        self.contactIdentifier = contactIdentifier
    }
}

public enum Outcome: String, Codable, CaseIterable, Sendable {
    case noAnswer, voicemail, spoke, interested, meetingBooked, callBack, notInterested
    case wrongNumber, doNotCall

    public var label: String {
        switch self {
        case .noAnswer: "No answer"
        case .voicemail: "Left voicemail"
        case .spoke: "Spoke to them"
        case .interested: "Interested"
        case .meetingBooked: "Meeting booked"
        case .callBack: "Call back"
        case .notInterested: "Not interested"
        case .wrongNumber: "Wrong number"
        case .doNotCall: "Do not call"
        }
    }

    /// Whether somebody picked up and talked.
    public var isConversation: Bool {
        ![.noAnswer, .voicemail, .wrongNumber].contains(self)
    }
}

/// What the user says happened on a call. Filled in over one or more sentences.
public struct CallReport: Codable, Equatable, Sendable {
    public var outcome: Outcome?
    /// The next call, or the meeting itself when one was booked.
    public var followUpOn: Date?
    public var emailOn: Date?
    /// The user's own words.
    public var note: String?

    public init(
        outcome: Outcome? = nil, followUpOn: Date? = nil, emailOn: Date? = nil, note: String? = nil
    ) {
        self.outcome = outcome
        self.followUpOn = followUpOn
        self.emailOn = emailOn
        self.note = note
    }

    public enum Question: Codable, Sendable { case outcome, details, date }

    /// What still has to be asked before this can be saved.
    public var missing: Question? {
        guard let outcome else { return .outcome }
        if outcome == .callBack, followUpOn == nil { return .date }
        if outcome == .spoke, followUpOn == nil, emailOn == nil, note == nil { return .details }
        return nil
    }

    /// Adds a later sentence to this one. The later one wins where both say something.
    public func adding(_ other: CallReport) -> CallReport {
        let keep = other.outcome == nil || (other.outcome == .spoke && outcome != nil)
        return CallReport(
            outcome: keep ? outcome : other.outcome, followUpOn: other.followUpOn ?? followUpOn,
            emailOn: other.emailOn ?? emailOn,
            note: [note, other.note].compactMap { $0 }.joined(separator: " ").nilIfEmpty)
    }
}

public struct CallRecord: Codable, Identifiable, Equatable, Sendable {
    public var id: UUID
    public var prospectID: UUID
    /// When the call was placed, or when it was logged if it was placed elsewhere.
    public var date: Date
    /// False when a prospect was marked without calling, such as "do not call".
    public var wasPlaced: Bool
    /// Seconds connected. Nil when the phone did not report it.
    public var duration: TimeInterval?
    public var outcome: Outcome
    public var followUpOn: Date?
    public var emailOn: Date?
    public var emailSent: Bool
    public var note: String?
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
