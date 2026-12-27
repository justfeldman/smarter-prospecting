import Foundation

public struct PhoneNumber: Codable, Hashable, Sendable {
    /// Digits with country code, such as +19055550123.
    public let e164: String
    public let ext: String?

    /// Reads the first usable number in a cell. Cells often hold two numbers or a label.
    public init?(_ text: String) {
        let pattern =
            #"(\+?)(\d[\d\s().\-–]{5,18}\d)(?:\s*,?\s*(?:ext\.?|extension|x|#)\s*(\d{1,6}))?"#
        // Excel stores plain numbers as doubles, so 9055550123 can arrive as 9055550123.0.
        let cleaned = text.replacingOccurrences(
            of: #"^(\d{10,11})\.0$"#, with: "$1", options: .regularExpression
        ).replacingOccurrences(of: "+1(", with: "+1 (").replacingOccurrences(of: "(", with: " ")
        guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive)
        else { return nil }
        let whole = NSRange(cleaned.startIndex..., in: cleaned)
        for match in regex.matches(in: cleaned, range: whole) {
            func group(_ index: Int) -> String? {
                Range(match.range(at: index), in: cleaned).map { String(cleaned[$0]) }
            }
            let digits = (group(2) ?? "").filter(\.isASCIIDigit)
            let ext = group(3)
            if group(1) == "+", !digits.hasPrefix("1") {
                guard (8...15).contains(digits.count) else { continue }
                e164 = "+" + digits
                self.ext = ext
                return
            }
            let national = digits.count == 11 && digits.hasPrefix("1")
                ? String(digits.dropFirst()) : digits
            // North American area codes and exchanges never start with 0 or 1.
            guard national.count == 10,
                let area = national.first, !"01".contains(area),
                !"01".contains(national[national.index(national.startIndex, offsetBy: 3)])
            else { continue }
            e164 = "+1" + national
            self.ext = ext
            return
        }
        return nil
    }

    public var display: String {
        var text = e164
        if e164.hasPrefix("+1"), e164.count == 12 {
            let digits = Array(e164.dropFirst(2))
            text = "\(String(digits[0..<3]))-\(String(digits[3..<6]))-\(String(digits[6...]))"
        }
        return ext.map { "\(text) ext. \($0)" } ?? text
    }

    /// Commas make the phone pause before it dials the extension.
    public var dialURL: URL? { URL(string: "tel:" + e164 + (ext.map { ",,\($0)" } ?? "")) }
}

extension Character {
    var isASCIIDigit: Bool { ("0"..."9").contains(self) }
}
