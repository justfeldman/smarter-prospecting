import Foundation

public struct ImportResult: Equatable, Sendable {
    public var prospects: [Prospect]
    /// Companies left out because their row has no usable phone number.
    public var withoutPhone: [String]
    public var sheet: String?
}

public enum ImportError: LocalizedError, Equatable {
    case unreadable, noHeader, noProspects

    public var errorDescription: String? {
        switch self {
        case .unreadable:
            "This file could not be read. Save it as .xlsx or .csv and try again."
        case .noHeader:
            "No column headings were found. The list needs a Company column and a Phone column."
        case .noProspects:
            "The list has no rows with a phone number."
        }
    }
}

public enum ListImporter {
    public static func read(_ data: Data) throws -> ImportResult {
        // Every .xlsx file is a zip archive, which starts with "PK".
        if data.starts(with: [0x50, 0x4B]) {
            for sheet in try XLSXReader.sheets(in: data) {
                do {
                    var result = try prospects(from: sheet.rows)
                    result.sheet = sheet.name
                    return result
                } catch ImportError.noHeader { continue }
            }
            throw ImportError.noHeader
        }
        return try prospects(from: CSVReader.rows(in: data))
    }

    private enum Field: CaseIterable {
        case company, phone, contact, title, email, type, location, notes

        var names: [String] {
            switch self {
            case .company:
                ["company", "company name", "business", "business name", "account", "organization"]
            case .phone:
                ["phone", "phone number", "telephone", "tel", "business phone", "main phone",
                    "direct phone", "mobile"]
            case .contact:
                ["contact", "contact name", "name", "ask for", "person", "full name"]
            case .title: ["title", "contact title", "job title", "position", "role"]
            case .email: ["email", "e mail", "email address", "contact email"]
            case .type: ["type", "type of business", "industry", "business type", "vertical"]
            case .location: ["location", "address", "mississauga location", "city"]
            case .notes: ["notes", "note", "additional notes", "comments"]
            }
        }
    }

    static func prospects(from rows: [[String]]) throws -> ImportResult {
        var columns: [Field: Int] = [:]
        // Lists often have a title above the headings, so look at the first few rows.
        guard let header = rows.prefix(15).firstIndex(where: { row in
            columns = match(row)
            return columns[.company] != nil && columns[.phone] != nil
        }) else { throw ImportError.noHeader }

        var result = ImportResult(prospects: [], withoutPhone: [], sheet: nil)
        for row in rows.dropFirst(header + 1) {
            func value(_ field: Field) -> String? {
                guard let index = columns[field], index < row.count else { return nil }
                let text = row[index].trimmingCharacters(in: .whitespacesAndNewlines)
                let empty = ["", "none", "n/a", "not found", "not known", "-"]
                return empty.contains(text.lowercased()) ? nil : text
            }
            guard let company = value(.company) else { continue }
            guard let phone = value(.phone).flatMap({ PhoneNumber($0) }) else {
                result.withoutPhone.append(company)
                continue
            }
            result.prospects.append(
                Prospect(
                    company: company, contact: value(.contact), title: value(.title),
                    phone: phone, email: value(.email).flatMap { $0.contains("@") ? $0 : nil },
                    businessType: value(.type), location: value(.location), notes: value(.notes)))
        }
        if result.prospects.isEmpty { throw ImportError.noProspects }
        return result
    }

    private static func match(_ row: [String]) -> [Field: Int] {
        let cells = row.map { Phrase($0).text }
        var columns: [Field: Int] = [:]
        for field in Field.allCases {
            for name in field.names {
                if let index = cells.firstIndex(of: name), !columns.values.contains(index) {
                    columns[field] = index
                    break
                }
            }
        }
        return columns
    }
}

enum CSVReader {
    static func rows(in data: Data) -> [[String]] {
        let encoding: String.Encoding =
            data.starts(with: [0xFF, 0xFE]) || data.starts(with: [0xFE, 0xFF]) ? .utf16 : .utf8
        // Older Excel exports are Windows text. Latin-1 can represent any byte, so this never fails.
        var text = String(data: data, encoding: encoding)
            ?? String(data: data, encoding: .windowsCP1252)
            ?? String(String.UnicodeScalarView(data.map { Unicode.Scalar($0) }))
        if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
        text = text.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let first = text.prefix { $0 != "\n" }
        let separator =
            [",", ";", "\t"].map(Character.init)
            .max { a, b in first.filter { $0 == a }.count < first.filter { $0 == b }.count } ?? ","

        var rows: [[String]] = []
        var row: [String] = []
        var cell = ""
        var quoted = false
        var characters = text.makeIterator()
        var pending = characters.next()
        while let character = pending {
            pending = characters.next()
            if quoted {
                if character != "\"" {
                    cell.append(character)
                } else if pending == "\"" {
                    cell.append("\"")
                    pending = characters.next()
                } else {
                    quoted = false
                }
            } else if character == "\"", cell.isEmpty {
                quoted = true
            } else if character == separator {
                row.append(cell)
                cell = ""
            } else if character == "\n" {
                rows.append(row + [cell])
                row = []
                cell = ""
            } else {
                cell.append(character)
            }
        }
        if !cell.isEmpty || !row.isEmpty { rows.append(row + [cell]) }
        return rows
    }
}
