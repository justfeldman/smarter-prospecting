import Foundation
import ZIPFoundation

#if canImport(FoundationXML)
    import FoundationXML
#endif

/// Reads cell text from an Excel workbook. Formulas give their last saved value.
enum XLSXReader {
    struct Sheet {
        let name: String
        let rows: [[String]]
    }

    /// Limits what a damaged or hostile file can make the phone unpack.
    private static let maximumBytes = 80_000_000

    static func sheets(in data: Data) throws -> [Sheet] {
        guard let archive = try? Archive(data: data, accessMode: .read, pathEncoding: nil),
            let workbook = try part("xl/workbook.xml", in: archive)
        else { throw ImportError.unreadable }

        var links: [String: String] = [:]
        if let relations = try part("xl/_rels/workbook.xml.rels", in: archive) {
            try parse(relations) { name, attributes in
                if name == "Relationship", let id = attributes["Id"] {
                    links[id] = attributes["Target"]
                }
            }
        }
        var found: [(name: String, path: String)] = []
        try parse(workbook) { name, attributes in
            guard name == "sheet", attributes["state"] != "hidden",
                attributes["state"] != "veryHidden",
                let target = attributes["r:id"].flatMap({ links[$0] })
            else { return }
            let path = target.hasPrefix("/") ? String(target.dropFirst()) : "xl/" + target
            found.append((attributes["name"] ?? "Sheet", path))
        }
        let shared = try part("xl/sharedStrings.xml", in: archive).map(sharedStrings) ?? []
        return try found.compactMap { sheet in
            guard let xml = try part(sheet.path, in: archive) else { return nil }
            return Sheet(name: sheet.name, rows: try rows(in: xml, shared: shared))
        }
    }

    private static func part(_ path: String, in archive: Archive) throws -> Data? {
        guard let entry = archive[path] else { return nil }
        guard entry.uncompressedSize <= maximumBytes else { throw ImportError.unreadable }
        var data = Data()
        _ = try archive.extract(entry) { data.append($0) }
        return data
    }

    private static func parse(
        _ data: Data, onStart: @escaping (String, [String: String]) -> Void
    ) throws { try Handler(start: onStart).run(data) }

    private static func sharedStrings(_ data: Data) throws -> [String] {
        var strings: [String] = []
        var current = ""
        var reading = false
        var phonetic = false
        try Handler(
            start: { name, _ in
                if name == "si" { current = "" }
                if name == "rPh" { phonetic = true }
                if name == "t" { reading = !phonetic }
            },
            text: { if reading { current += $0 } },
            end: { name in
                if name == "t" { reading = false }
                if name == "rPh" { phonetic = false }
                if name == "si" { strings.append(current) }
            }
        ).run(data)
        return strings
    }

    private static func rows(in data: Data, shared: [String]) throws -> [[String]] {
        var rows: [[String]] = []
        var row: [String] = []
        var column = 0
        var type = ""
        var value = ""
        var reading = false
        try Handler(
            start: { name, attributes in
                switch name {
                case "row":
                    row = []
                    column = 0
                case "c":
                    if let reference = attributes["r"] { column = index(of: reference) }
                    type = attributes["t"] ?? ""
                    value = ""
                case "v", "t": reading = true
                default: break
                }
            },
            text: { if reading { value += $0 } },
            end: { name in
                switch name {
                case "v", "t": reading = false
                case "c":
                    if type == "s" {
                        value = Int(value).flatMap { shared.indices.contains($0) ? shared[$0] : nil }
                            ?? ""
                    } else if type.isEmpty || type == "n", let number = Double(value),
                        number == number.rounded(), abs(number) < 1e15
                    {
                        value = String(Int64(number))
                    }
                    // Excel allows 16,384 columns; anything beyond that is a damaged file.
                    if column < 16_384 {
                        while row.count < column { row.append("") }
                        row.append(value)
                    }
                    column += 1
                case "row": rows.append(row)
                default: break
                }
            }
        ).run(data)
        return rows
    }

    /// "B7" is column 1.
    private static func index(of reference: String) -> Int {
        reference.utf8.prefix { $0 >= 65 && $0 <= 90 }.prefix(4)
            .reduce(0) { $0 * 26 + Int($1) - 64 } - 1
    }

    private final class Handler: NSObject, XMLParserDelegate {
        private let start: (String, [String: String]) -> Void
        private let text: (String) -> Void
        private let end: (String) -> Void

        init(
            start: @escaping (String, [String: String]) -> Void,
            text: @escaping (String) -> Void = { _ in },
            end: @escaping (String) -> Void = { _ in }
        ) {
            self.start = start
            self.text = text
            self.end = end
        }

        func run(_ data: Data) throws {
            let parser = XMLParser(data: data)
            parser.delegate = self
            guard parser.parse() else { throw ImportError.unreadable }
        }

        func parser(
            _ parser: XMLParser, didStartElement name: String, namespaceURI: String?,
            qualifiedName: String?, attributes: [String: String]
        ) { start(name.split(separator: ":").last.map(String.init) ?? name, attributes) }

        func parser(_ parser: XMLParser, foundCharacters string: String) { text(string) }

        func parser(
            _ parser: XMLParser, didEndElement name: String, namespaceURI: String?,
            qualifiedName: String?
        ) { end(name.split(separator: ":").last.map(String.init) ?? name) }
    }
}
