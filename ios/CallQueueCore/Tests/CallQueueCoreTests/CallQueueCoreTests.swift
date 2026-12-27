import XCTest
import ZIPFoundation

@testable import CallQueueCore

private let calendar: Calendar = {
    var value = Calendar(identifier: .gregorian)
    value.timeZone = TimeZone(identifier: "America/Toronto")!
    return value
}()

private func day(_ year: Int, _ month: Int, _ day: Int, hour: Int = 0) -> Date {
    calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour))!
}

/// Monday, 9 am.
private let monday = day(2026, 12, 28, hour: 9)

final class PhoneNumberTests: XCTestCase {
    func testReadsTheFormatsListsActuallyUse() {
        for text in [
            "905-555-0123", "(905) 555-0123", "9055550123", "9055550123.0", "+1(905) 555-0123",
            "+1 (905) 555 0123", "905.555.0123", "1-905-555-0123", "+19055550123",
            "905-555-0123 (Sampleton); 905-555-0199 (HQ)", "905-5550123",
        ] {
            XCTAssertEqual(PhoneNumber(text)?.e164, "+19055550123", text)
        }
    }

    func testKeepsExtensions() {
        let phone = PhoneNumber("905-555-0123 ext. 227")
        XCTAssertEqual(phone?.display, "905-555-0123 ext. 227")
        XCTAssertEqual(phone?.dialURL?.absoluteString, "tel:+19055550123,,227")
    }

    func testRejectsWhatCannotBeDialled() {
        for text in ["", "Not found", "555-0123", "123-555-0123", "905-055-0123", "2026-12-28"] {
            XCTAssertNil(PhoneNumber(text), text)
        }
    }

    func testReadsNumbersAbroad() {
        XCTAssertEqual(PhoneNumber("+44 20 7946 0958")?.e164, "+442079460958")
    }
}

final class VoiceCommandTests: XCTestCase {
    private func hear(_ text: String, _ stage: VoiceCommand.Stage) -> VoiceCommand? {
        VoiceCommand.parse(
            text, stage: stage, contact: "Sarah Chen", now: monday, calendar: calendar)
    }

    private func report(_ text: String) -> CallReport? {
        guard case .report(let report) = hear(text, .afterCall) else { return nil }
        return report
    }

    func testCallsOnlyOnAClearCommand() {
        for text in ["Call", "call.", "Okay, call.", "Dial", "Call Sarah"] {
            XCTAssertEqual(hear(text, .ready), .call, text)
        }
        for text in [
            "Don't call", "I'll call my wife", "call back Friday", "they said call", "Next call",
            "Call Michael", "do not call them",
        ] {
            XCTAssertNotEqual(hear(text, .ready), .call, text)
        }
        XCTAssertNil(hear("call", .afterCall))
    }

    func testHearsTheSessionCommands() {
        let expected: [(String, VoiceCommand)] = [
            ("Next call", .next), ("Repeat prospect", .repeatDetails), ("Skip", .skip),
            ("Tell me about them", .about), ("How many left?", .remaining),
            ("Go back", .previous), ("Pause calling", .pause), ("Undo that", .undo),
            ("Stop", .stop), ("Add a note: ask for Dana.", .note("ask for Dana.")),
        ]
        for (text, command) in expected { XCTAssertEqual(hear(text, .ready), command, text) }
    }

    func testMarksAProspectWithoutCalling() {
        XCTAssertEqual(hear("Do not call", .ready), .report(CallReport(outcome: .doNotCall)))
        XCTAssertNil(hear("interested", .ready))
    }

    func testHearsEachOutcome() {
        let friday = day(2027, 1, 1)
        let expected: [(String, Outcome, Date?)] = [
            ("No answer", .noAnswer, nil), ("No answer. Next call.", .noAnswer, nil),
            ("They didn’t answer", .noAnswer, nil), ("Interested", .interested, nil),
            ("Not interested", .notInterested, nil), ("Call back Friday", .callBack, friday),
            ("He isn't really interested", .notInterested, nil),
            ("No answer, call back Friday", .noAnswer, friday),
            ("Don't call back", .doNotCall, nil), ("Call back", .callBack, nil),
            ("Interested, call back Friday", .interested, friday),
            ("Left a voicemail", .voicemail, nil), ("Wrong number", .wrongNumber, nil),
            ("Went to voicemail, didn't leave a message", .noAnswer, nil),
            ("Meeting booked Friday at 2", .meetingBooked, day(2027, 1, 1, hour: 14)),
            ("Booked a demo for Friday at 10 a.m.", .meetingBooked, day(2027, 1, 1, hour: 10)),
            ("Don't call them until Friday", .callBack, friday), ("Spoke to them", .spoke, nil),
            ("Not the owner but interested", .interested, nil),
            ("Not interested in switching but interested in seeing it", .interested, nil),
            ("She's not in today, try tomorrow", .callBack, day(2026, 12, 29)),
            ("Meeting booked for Thursday January 7th", .meetingBooked, day(2027, 1, 7)),
            ("Interested, book a meeting next week", .interested, day(2027, 1, 4)),
        ]
        for (text, outcome, date) in expected {
            XCTAssertEqual(report(text)?.outcome, outcome, text)
            XCTAssertEqual(report(text)?.followUpOn, date, text)
        }
        XCTAssertNil(report("No answer. Next call.")?.note)
        XCTAssertNil(hear("nice weather", .afterCall))
    }

    func testReadsAWholeConversation() {
        let owner = """
            Spoke to the owner. They're currently using another provider, but interested in seeing \
            what we're building. Send an email tomorrow and follow up in two weeks.
            """
        XCTAssertEqual(
            report(owner),
            CallReport(
                outcome: .interested, followUpOn: day(2027, 1, 11), emailOn: day(2026, 12, 29),
                note: owner))
        XCTAssertEqual(
            report("Interested. Send an email tomorrow. Follow up next Friday."),
            CallReport(
                outcome: .interested, followUpOn: day(2027, 1, 8), emailOn: day(2026, 12, 29)))
        let sarah = "Spoke to Sarah. She's interested in learning more. Call her next Wednesday."
        XCTAssertEqual(report(sarah)?.followUpOn, day(2027, 1, 6))
        XCTAssertEqual(report(sarah)?.outcome, .interested)
        // Speech recognition often leaves out the punctuation.
        let run = "spoke to the controller not interested right now try again in March send her an email"
        XCTAssertEqual(report(run)?.outcome, .notInterested)
        XCTAssertEqual(report(run)?.followUpOn, day(2027, 3, 1))
        XCTAssertEqual(report(run)?.emailOn, day(2026, 12, 28))
    }

    func testDoesNotInventEmailsMeetingsOrDates() {
        for text in [
            "Spoke to Dana, got her email address", "They don't send email to anyone",
            "Interested but we didn't book a meeting", "Interested, they met us last Friday",
        ] {
            XCTAssertNil(report(text)?.emailOn, text)
            XCTAssertNil(report(text)?.followUpOn, text)
            XCTAssertNotEqual(report(text)?.outcome, .meetingBooked, text)
        }
    }

    func testAsksForWhatIsMissingAndCombinesTheAnswer() {
        XCTAssertEqual(report("Call back")?.missing, .date)
        XCTAssertEqual(report("Spoke to them")?.missing, .details)
        XCTAssertEqual(report("They already have a system they like")?.missing, .outcome)
        XCTAssertNil(report("No answer")?.missing)
        let combined = report("Spoke to them")!.adding(report("Interested, call back Friday")!)
        XCTAssertEqual(
            combined, CallReport(outcome: .interested, followUpOn: day(2027, 1, 1)))
        XCTAssertEqual(report("Call back")!.adding(report("Thursday")!).followUpOn, day(2026, 12, 31))
    }

    func testReadsDates() {
        let expected = [
            "tomorrow": day(2026, 12, 29), "Friday": day(2027, 1, 1), "Monday": day(2027, 1, 4),
            "next Friday": day(2027, 1, 8), "next Monday": day(2027, 1, 4),
            "Wednesday next week": day(2027, 1, 6), "a week from Friday": day(2027, 1, 8),
            "next week": day(2027, 1, 4), "in two weeks": day(2027, 1, 11),
            "in a couple of weeks": day(2027, 1, 11), "in 3 days": day(2026, 12, 31),
            "January 15th": day(2027, 1, 15), "the 15th of January": day(2027, 1, 15),
            "the 15th": day(2027, 1, 15), "December 30": day(2026, 12, 30),
            "in a month": day(2027, 1, 28), "in February": day(2027, 2, 1),
            "in two hours": day(2026, 12, 28, hour: 11), "at 3 p.m.": day(2026, 12, 28, hour: 15),
            "this afternoon": day(2026, 12, 28, hour: 14), "2 pm Friday": day(2027, 1, 1, hour: 14),
        ]
        for (text, date) in expected {
            XCTAssertEqual(SpokenDate.parse(text, now: monday, calendar: calendar), date, text)
        }
        for text in ["", "maybe", "February 30", "may I", "in 0 days", "last Friday", "at 8 am"] {
            XCTAssertNil(SpokenDate.parse(text, now: monday, calendar: calendar), text)
        }
    }
}

final class ScriptTests: XCTestCase {
    private let script = Script(now: monday, calendar: calendar)

    func testAnnouncesWhoIsNextAndWhatWasSaidBefore() {
        var queue = CallQueue()
        queue.add([
            Prospect(
                company: "Quillmont Packaging", contact: "Rafi Osterman", title: "Finance Director",
                phone: PhoneNumber("905-555-0121")!, location: "12 Sample Road, Unit 3, Sampleton, ON L5T 0A0 (head office)")
        ])
        let prospect = queue.prospects[0]
        XCTAssertEqual(
            script.announcement(prospect, in: queue),
            "Next prospect: Rafi Osterman, Finance Director at Quillmont Packaging. "
                + "In Sampleton. Number ending in 0 1 2 1. Ready to call?")
        queue.log(
            CallReport(outcome: .interested, note: "Wanted a demo"), for: prospect.id,
            at: day(2026, 12, 22))
        XCTAssertTrue(
            script.announcement(prospect, in: queue)
                .contains("You called Tuesday, December 22: Wanted a demo."))
    }

    func testReadsBackWhatWasSaved() {
        var queue = CallQueue()
        let record = queue.log(
            CallReport(
                outcome: .interested, followUpOn: day(2027, 1, 8, hour: 14),
                emailOn: day(2026, 12, 29)), for: UUID(), at: monday)
        XCTAssertEqual(
            script.saved(record),
            "Saved. interested, follow up Friday, January 8 at 2 PM, email tomorrow.")
        XCTAssertEqual(
            script.summary(queue), "You made 1 call today, spoke to 1 person, and booked 0 meetings.")
    }
}

final class CallQueueTests: XCTestCase {
    private func queue(_ count: Int) -> CallQueue {
        var queue = CallQueue()
        queue.add(
            (0..<count).map {
                Prospect(company: "Company \($0)", phone: PhoneNumber("905-555-010\($0)")!)
            })
        return queue
    }

    private func names(_ queue: CallQueue, _ date: Date) -> [String] {
        queue.upNext(at: date, calendar: calendar).map { String($0.company.suffix(1)) }
    }

    func testWorksThroughTheListAndRetriesTheNextDay() {
        var queue = queue(3)
        queue.log(CallReport(outcome: .noAnswer), for: queue.prospects[0].id, at: monday)
        XCTAssertEqual(names(queue, monday), ["1", "2"])
        XCTAssertEqual(names(queue, day(2026, 12, 29, hour: 8)), ["1", "2", "0"])
    }

    func testCallBacksComeFirstOnTheirDay() {
        var queue = queue(3)
        queue.log(
            CallReport(outcome: .callBack, followUpOn: day(2027, 1, 1)), for: queue.prospects[2].id, at: monday)
        XCTAssertEqual(names(queue, day(2026, 12, 31, hour: 9)), ["0", "1"])
        XCTAssertEqual(names(queue, day(2027, 1, 1, hour: 8)), ["2", "0", "1"])
        XCTAssertEqual(names(queue, day(2027, 1, 5)), ["2", "0", "1"])
    }

    func testRefusalsNeverComeBack() {
        var queue = queue(2)
        queue.log(CallReport(outcome: .notInterested), for: queue.prospects[0].id, at: monday)
        queue.log(CallReport(outcome: .wrongNumber), for: queue.prospects[1].id, at: monday)
        XCTAssertEqual(names(queue, day(2028, 1, 1)), [])
    }

    func testABlockedNumberIsNeverOfferedAgainUnderAnyName() {
        var queue = queue(1)
        let same = Prospect(company: "Other name", phone: queue.prospects[0].phone)
        queue.add([same])
        queue.log(CallReport(outcome: .doNotCall), for: same.id, at: monday, wasPlaced: false)
        XCTAssertEqual(names(queue, day(2027, 6, 1)), [])
        XCTAssertEqual(queue.add([Prospect(company: "Third", phone: same.phone)]), 0)
        XCTAssertEqual(queue.totals(on: monday, calendar: calendar), CallQueue.Totals())
    }

    func testKeepsEmailsAndMeetingsAndNotes() {
        var queue = queue(2)
        let first = queue.log(
            CallReport(outcome: .interested, emailOn: day(2026, 12, 29)),
            for: queue.prospects[0].id, at: monday)
        queue.log(CallReport(outcome: .meetingBooked), for: queue.prospects[1].id, at: monday)
        queue.addNote("Likes it", for: queue.prospects[0].id)
        XCTAssertEqual(queue.records[0].note, "Likes it")
        XCTAssertEqual(queue.emailsToSend().map(\.due), [day(2026, 12, 29)])
        queue.setEmailSent(true, for: first.id)
        XCTAssertTrue(queue.emailsToSend().isEmpty)
        XCTAssertEqual(names(queue, day(2027, 6, 1)), [])
        XCTAssertEqual(
            queue.totals(on: monday, calendar: calendar),
            CallQueue.Totals(calls: 2, conversations: 2, interested: 1, meetings: 1))
    }

    func testStopsTryingAfterFourMissesUnlessACallWasPromised() {
        var cold = queue(1)
        var promised = queue(1)
        promised.log(
            CallReport(outcome: .callBack, followUpOn: day(2026, 12, 21)), for: promised.prospects[0].id, at: day(2026, 12, 20))
        for offset in 0..<4 {
            let date = day(2026, 12, 21 + offset, hour: 9)
            cold.log(CallReport(outcome: .noAnswer), for: cold.prospects[0].id, at: date)
            promised.log(CallReport(outcome: .noAnswer), for: promised.prospects[0].id, at: date)
        }
        XCTAssertEqual(names(cold, monday), [])
        XCTAssertEqual(names(promised, monday), ["0"])
    }

    func testSkipMovesToTheBackForToday() {
        var queue = queue(3)
        queue.skip(queue.prospects[0].id, at: monday)
        XCTAssertEqual(names(queue, monday), ["1", "2", "0"])
        XCTAssertEqual(names(queue, day(2026, 12, 29)), ["0", "1", "2"])
    }

    func testUndoRestoresTheProspect() {
        var queue = queue(2)
        queue.log(CallReport(outcome: .notInterested), for: queue.prospects[0].id, at: monday)
        queue.undo()
        XCTAssertEqual(names(queue, monday), ["0", "1"])
        XCTAssertNil(queue.undo())
    }

    func testImportingTwiceAddsNothing() {
        var queue = queue(2)
        XCTAssertEqual(queue.add(queue.prospects), 0)
    }

    func testFollowUpsListInterestAndDates() {
        var queue = queue(3)
        queue.log(CallReport(outcome: .interested), for: queue.prospects[0].id, at: monday)
        queue.log(
            CallReport(outcome: .callBack, followUpOn: day(2027, 1, 1)), for: queue.prospects[1].id, at: monday)
        XCTAssertEqual(
            queue.followUps(calendar: calendar).map(\.prospect.company), ["Company 1", "Company 0"])
    }

    func testExportsHistorySafely() {
        var queue = CallQueue()
        queue.add([Prospect(company: "=Quill \"Q\", Ltd", phone: PhoneNumber("905-555-0101")!)])
        queue.log(
            CallReport(outcome: .callBack, followUpOn: day(2027, 1, 1)), for: queue.prospects[0].id, at: monday, duration: 62.4)
        let line = HistoryExport.csv(queue, calendar: calendar).components(separatedBy: "\r\n")[1]
        XCTAssertEqual(
            line,
            #""2026-12-28","09:00","'=Quill ""Q"", Ltd","","","905-555-0101","Call back","2027-01-01","","62","""#
        )
    }

    func testPracticeListIsCompleteAndRemovable() {
        var queue = CallQueue()
        XCTAssertEqual(queue.add(PracticeList.prospects), 5)
        queue.log(CallReport(outcome: .interested), for: queue.prospects[0].id, at: monday)
        queue.removePractice()
        XCTAssertEqual(queue, CallQueue())
    }
}

final class CallSessionTests: XCTestCase {
    private var session = CallSession()

    override func setUp() {
        session = CallSession()
        session.queue.add([
            Prospect(
                company: "Quillmont Packaging", contact: "Rafi Osterman",
                phone: PhoneNumber("905-555-0101")!),
            Prospect(
                company: "Tannis Creek", contact: "Mira Delacourt",
                phone: PhoneNumber("905-555-0102")!),
        ])
    }

    private func say(_ text: String) -> String {
        session.hear(text, now: monday, calendar: calendar).map {
            switch $0 {
            case .say(let speech): speech
            case .dial(let prospect): "DIAL \(prospect.phone.e164)"
            }
        }.joined(separator: " ")
    }

    private func end() -> [CallSession.Action] {
        session.callEnded(duration: 30, now: monday, calendar: calendar)
    }

    func testTheWholeLoop() {
        let start = session.start(now: monday, calendar: calendar)
        XCTAssertEqual(
            start,
            [.say("Next prospect: Rafi Osterman at Quillmont Packaging. Number ending in 0 1 0 1. "
                + "Ready to call?")])
        XCTAssertEqual(say("Call"), "DIAL +19055550101")
        XCTAssertEqual(session.phase, .calling)
        XCTAssertEqual(end(), [.say("How did it go?")])
        let next = say("Interested. Send an email tomorrow. Follow up next Friday.")
        XCTAssertTrue(
            next.hasPrefix("Saved. interested, follow up Friday, January 8, email tomorrow. "), next)
        XCTAssertTrue(next.contains("Next prospect: Mira Delacourt"), next)
        XCTAssertEqual(session.queue.records.first?.duration, 30)
        XCTAssertEqual(say("Call"), "DIAL +19055550102")
        _ = end()
        XCTAssertTrue(say("No answer. Next call.").contains("You made 2 calls today"))
        XCTAssertEqual(session.phase, .idle)
    }

    func testNeverDialsTwiceOrWithoutACommand() {
        _ = session.start(now: monday, calendar: calendar)
        XCTAssertTrue(say("Next call").hasPrefix("Next prospect: Rafi"))
        XCTAssertEqual(say("I should call my wife"), "")
        _ = say("Call")
        XCTAssertEqual(say("Call"), "")
    }

    func testAsksUntilTheCallCanBeSaved() {
        _ = session.start(now: monday, calendar: calendar)
        _ = say("Call")
        _ = end()
        XCTAssertEqual(say("Spoke to them"), "What did they say?")
        XCTAssertTrue(say("They use another provider").contains("Next prospect: Mira"))
        let record = session.queue.records[0]
        XCTAssertEqual(record.outcome, .spoke)
        XCTAssertEqual(record.note, "They use another provider")

        _ = say("Call")
        _ = end()
        XCTAssertEqual(say("They already have a system they like"), "How did it go?")
        XCTAssertEqual(say("Call back"), "When should I bring them back?")
        XCTAssertTrue(say("Thursday").hasPrefix("Saved. call back Thursday, December 31."))
        XCTAssertEqual(session.queue.records[1].note, "They already have a system they like")
    }

    func testGoingBackSkippingAndUndoing() {
        _ = session.start(now: monday, calendar: calendar)
        XCTAssertTrue(say("Skip").contains("Mira"))
        XCTAssertTrue(say("Go back").contains("Rafi"))
        _ = say("Call")
        _ = end()
        XCTAssertTrue(say("Not interested").contains("Mira"))
        XCTAssertEqual(say("Undo that"), "Undone. How did it go with Rafi Osterman?")
        XCTAssertTrue(say("Call back tomorrow").hasPrefix("Saved. call back tomorrow."))
        XCTAssertEqual(session.queue.records.map(\.outcome), [.callBack])
    }

    func testPauseKeepsAnUnfinishedCall() {
        _ = session.start(now: monday, calendar: calendar)
        _ = say("Call")
        _ = end()
        XCTAssertEqual(say("Pause"), "Paused.")
        XCTAssertEqual(
            session.start(now: monday, calendar: calendar),
            [.say("How did it go with Rafi Osterman?")])
        XCTAssertEqual(say("Stop"), "First, how did it go with Rafi Osterman?")
        XCTAssertTrue(say("Cancel").contains("Rafi"))
        XCTAssertTrue(session.queue.records.isEmpty)
        XCTAssertTrue(say("Stop").hasPrefix("You made 0 calls today"))
    }

    func testPracticeCompaniesAreNeverDialled() {
        session = CallSession()
        session.queue.add(PracticeList.prospects)
        _ = session.start(now: monday, calendar: calendar)
        XCTAssertEqual(say("Call"), "Practice call, nothing was dialled. How did it go?")
        XCTAssertEqual(session.phase, .reporting)
    }

    func testDoNotCallWithoutCalling() {
        _ = session.start(now: monday, calendar: calendar)
        XCTAssertTrue(say("Do not call").contains("Mira"))
        XCTAssertEqual(session.queue.totals(on: monday, calendar: calendar).calls, 0)
    }

    func testSurvivesSavingInTheMiddleOfACall() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(
            "\(UUID())/session.json")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        let file = SessionFile(url: url)
        XCTAssertEqual(try file.load(), CallSession())
        _ = session.start(now: monday, calendar: calendar)
        _ = say("Call")
        try file.save(session)
        session = try file.load()
        XCTAssertEqual(session.phase, .calling)
        _ = end()
        XCTAssertTrue(say("Interested").contains("Mira"))
        try Data("broken".utf8).write(to: url)
        XCTAssertThrowsError(try file.load())
    }
}

final class ListImporterTests: XCTestCase {
    func testReadsCSVWithTitleRowsQuotesAndMissingPhones() throws {
        let csv = """
            My list,,,
            Company Name,Contact Name,Phone,E-mail
            "Quillmont, Ltd",Rafi Osterman,905-555-0101,rafi@quillmont.example
            Bexwick,"Dana ""D"" Whitlock",(905) 555-0102,Not found
            Tannis,,Not found,
            """
        let result = try ListImporter.read(Data(csv.utf8))
        XCTAssertEqual(result.prospects.map(\.company), ["Quillmont, Ltd", "Bexwick"])
        XCTAssertEqual(result.prospects[1].contact, "Dana \"D\" Whitlock")
        XCTAssertEqual(result.prospects.map(\.email), ["rafi@quillmont.example", nil])
        XCTAssertEqual(result.withoutPhone, ["Tannis"])
    }

    func testReadsSemicolonsAndWindowsText() throws {
        let data = Data("Company;Phone\r\nCaf".utf8) + [0xE9] + Data(" Orrin;9055550101\r\n".utf8)
        XCTAssertEqual(try ListImporter.read(data).prospects.first?.company, "Café Orrin")
    }

    func testExplainsFilesItCannotUse() {
        XCTAssertThrowsError(try ListImporter.read(Data("a,b\n1,2".utf8))) {
            XCTAssertEqual($0 as? ImportError, .noHeader)
        }
        XCTAssertThrowsError(try ListImporter.read(Data("Company,Phone\nQuill,none".utf8))) {
            XCTAssertEqual($0 as? ImportError, .noProspects)
        }
        XCTAssertThrowsError(try ListImporter.read(Data([0x50, 0x4B, 1, 2]))) {
            XCTAssertEqual($0 as? ImportError, .unreadable)
        }
    }

    func testReadsAWorkbookAndSkipsSheetsWithoutAList() throws {
        let cell = { (ref: String, index: Int) in #"<c r="\#(ref)" t="s"><v>\#(index)</v></c>"# }
        let main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
        let data = try workbook([
            "xl/workbook.xml": """
            <workbook xmlns="\(main)" xmlns:r="r"><sheets>
            <sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Calls" sheetId="2" r:id="rId2"/>
            </sheets></workbook>
            """,
            "xl/_rels/workbook.xml.rels": """
            <Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
            <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>
            """,
            "xl/sharedStrings.xml": """
            <sst xmlns="\(main)"><si><t>Company</t></si><si><t>Phone</t></si>
            <si><r><t>Orrin &amp; </t></r><r><t>Vale</t></r></si></sst>
            """,
            "xl/worksheets/sheet1.xml":
                "<worksheet><sheetData><row><c r=\"A1\"><v>5</v></c></row></sheetData></worksheet>",
            "xl/worksheets/sheet2.xml": """
            <worksheet><sheetData><row>\(cell("A1", 0))\(cell("C1", 1))</row>
            <row>\(cell("A2", 2))<c r="C2"><v>9.05555010E9</v></c></row>
            <row><c r="A3" t="inlineStr"><is><t>Bexwick</t></is></c>\
            <c r="C3" t="str"><v>905-555-0103</v></c></row></sheetData></worksheet>
            """,
        ])
        let result = try ListImporter.read(data)
        XCTAssertEqual(result.sheet, "Calls")
        XCTAssertEqual(result.prospects.map(\.company), ["Orrin & Vale", "Bexwick"])
        XCTAssertEqual(result.prospects[0].phone.display, "905-555-0100")
    }

    private func workbook(_ parts: [String: String]) throws -> Data {
        let archive = try Archive(accessMode: .create)
        for (path, text) in parts {
            let data = Data(text.utf8)
            try archive.addEntry(
                with: path, type: .file, uncompressedSize: Int64(data.count),
                compressionMethod: .deflate
            ) { position, size in data.subdata(in: Int(position)..<Int(position) + size) }
        }
        return archive.data!
    }
}
