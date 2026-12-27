import Foundation

/// Reads dates and times in phrases such as "next Friday at 2" or "in two weeks".
public enum SpokenDate {
    static let weekdays = [
        "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
    ]
    static let months = [
        "january", "february", "march", "april", "may", "june", "july", "august", "september",
        "october", "november", "december",
    ]
    private static let numbers = [
        "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
        "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    ]
    static let vocabulary: Set<String> = Set(weekdays + months + numbers.keys).union([
        "tomorrow", "today", "later", "this", "afternoon", "tonight", "next", "in", "on", "at", "the",
        "for", "from", "now", "weekfrom", "early", "mid", "noon", "am", "pm", "minutes", "hour",
        "hours", "day", "days", "week", "weeks", "month", "months",
    ])

    /// The first date said. A date without a time is the start of that day.
    public static func parse(_ spoken: String, now: Date, calendar: Calendar = .current) -> Date? {
        mentions(in: Phrase(spoken).words, now: now, calendar: calendar).first?.1
    }

    /// Every future date said, with its word position.
    static func mentions(
        in words: [String], now: Date, calendar: Calendar
    ) -> [(Int, Date)] {
        let days = words.indices.compactMap { index in
            day(at: index, in: words, now: now, calendar: calendar).map { (index, $0) }
        }
        var times = times(in: words, days: days.map(\.0))
        var found = days.map { index, date -> (Int, Date) in
            guard let nearest = times.indices.min(by: {
                abs(times[$0].index - index) < abs(times[$1].index - index)
            }), abs(times[nearest].index - index) <= 4 else { return (index, date) }
            let time = times.remove(at: nearest)
            return (
                index,
                calendar.date(bySettingHour: time.hour, minute: time.minute, second: 0, of: date)
                    ?? date
            )
        }
        // "Call back at 3 pm" with no day means today.
        for time in times where days.isEmpty {
            if let date = calendar.date(
                bySettingHour: time.hour, minute: time.minute, second: 0, of: now), date > now
            {
                found.append((time.index, date))
            }
        }
        return found.sorted { $0.0 < $1.0 }
    }

    private static func day(
        at index: Int, in words: [String], now: Date, calendar: Calendar
    ) -> Date? {
        let word = words[index]
        let before = index > 0 ? words[index - 1] : ""
        let after = index + 1 < words.count ? words[index + 1] : ""
        let today = calendar.startOfDay(for: now)
        func days(_ count: Int) -> Date? { calendar.date(byAdding: .day, value: count, to: today) }
        // Early afternoon, or two hours from now once that has passed.
        func laterToday() -> Date? {
            let early = calendar.date(bySettingHour: 14, minute: 0, second: 0, of: now)
            return [early, calendar.date(byAdding: .hour, value: 2, to: now)].compactMap { $0 }.max()
        }

        if word == "tomorrow" { return days(1) }
        // "Spoke to them today" is not a follow-up date.
        if word == "today", ["later", "back", "again", "up", "email"].contains(before) {
            return laterToday()
        }
        if word == "afternoon", before == "this" { return laterToday() }

        // In "Thursday January 7" the month and day decide.
        let isNamedDate = months.contains(after) && index + 2 < words.count
            && words[index + 2].first?.isASCIIDigit == true
        if let day = weekdays.firstIndex(of: word), before != "last", !isNamedDate {
            let current = calendar.component(.weekday, from: today) - 1
            let ahead = (day - current + 7) % 7
            let coming = ahead == 0 ? 7 : ahead
            if before == "weekfrom" { return days(coming + 7) }
            // "Next Friday" means Friday of next week; weeks start on Monday.
            if before == "next" { return days(7 - (current + 6) % 7 + (day + 6) % 7) }
            return days(coming)
        }
        if before == "next", word == "week" { return days(7) }
        if before == "next", word == "month" {
            return calendar.date(byAdding: .month, value: 1, to: today)
        }
        if let count = numbers[before] ?? Int(before), (1...365).contains(count),
            (index > 1 && words[index - 2] == "in") || after == "from"
        {
            switch word {
            case "minute", "minutes": return calendar.date(byAdding: .minute, value: count, to: now)
            case "hour", "hours": return calendar.date(byAdding: .hour, value: count, to: now)
            case "day", "days": return days(count)
            case "week", "weeks": return days(count * 7)
            case "month", "months": return calendar.date(byAdding: .month, value: count, to: today)
            default: break
            }
        }
        let digits = word.prefix { $0.isASCIIDigit }
        if before == "the", let day = Int(digits), ["st", "nd", "rd", "th"].contains(word.dropFirst(digits.count)) {
            return future(DateComponents(day: day), after: today, calendar: calendar)
        }
        if let month = months.firstIndex(of: word) {
            let said = after.prefix { $0.isASCIIDigit }
            if let day = Int(said), ["", "st", "nd", "rd", "th"].contains(after.dropFirst(said.count)) {
                return future(
                    DateComponents(month: month + 1, day: day), after: today, calendar: calendar)
            }
            if ["in", "early", "until", "mid"].contains(before) {
                let day = before == "mid" ? 15 : 1
                return future(
                    DateComponents(month: month + 1, day: day), after: today, calendar: calendar)
            }
        }
        return nil
    }

    /// The next real date with these parts. February 30 gives nil, not March.
    private static func future(
        _ parts: DateComponents, after today: Date, calendar: Calendar
    ) -> Date? {
        guard let day = parts.day, (1...31).contains(day),
            let limit = calendar.date(byAdding: .month, value: 13, to: today),
            let date = calendar.nextDate(after: today, matching: parts, matchingPolicy: .strict),
            date < limit
        else { return nil }
        return date
    }

    private static func times(
        in words: [String], days: [Int]
    ) -> [(index: Int, hour: Int, minute: Int)] {
        var found: [(index: Int, hour: Int, minute: Int)] = []
        for (index, word) in words.enumerated() {
            let before = index > 0 ? words[index - 1] : ""
            if word == "noon" {
                found.append((index, 12, 0))
                continue
            }
            guard let hour = Int(word), (1...12).contains(hour) else { continue }
            var next = index + 1
            var minute = 0
            if next < words.count, words[next].count == 2, let value = Int(words[next]), value < 60 {
                minute = value
                next += 1
            }
            let half = next < words.count && ["am", "pm"].contains(words[next]) ? words[next] : nil
            let ends = next >= words.count || days.contains(next) || words[next] == "on"
            let followsDay = days.contains(index - 2)
            // Without am or pm, "at 2" is a time only beside a day or at the end of the sentence.
            guard half != nil || (before == "at" && (ends || followsDay)) else { continue }
            let isAfternoon = half.map { $0 == "pm" } ?? (hour < 8)
            found.append((index, hour % 12 + (isAfternoon || (half == nil && hour == 12) ? 12 : 0), minute))
        }
        return found
    }
}
