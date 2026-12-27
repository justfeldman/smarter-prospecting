import Foundation

/// Fictional companies for trying the app. Their 555-01xx numbers are reserved for fiction.
public enum PracticeList {
    public static let prospects: [Prospect] = [
        ("Harbourline Fixtures", "Dana Whitlock", "Controller", "Store fixtures"),
        ("Quillmont Packaging", "Rafi Osterman", "President", "Packaging"),
        ("Tannis Creek Foods", "Mira Delacourt", "Chief Financial Officer", "Food manufacturing"),
        ("Bexwick Tooling", nil, nil, "Machining"),
        ("Orrin & Vale Logistics", "Sam Peverell", "Owner", "Trucking and storage"),
    ].enumerated().compactMap { index, row in
        PhoneNumber("905-555-01\(String(format: "%02d", index + 10))").map {
            Prospect(
                company: row.0, contact: row.1, title: row.2, phone: $0, businessType: row.3,
                location: "Mississauga, ON", notes: "Practice company. Nothing is dialled.",
                isPractice: true)
        }
    }
}
