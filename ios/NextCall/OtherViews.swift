import CallQueueCore
import SwiftUI
import UniformTypeIdentifiers

struct FollowUpsView: View {
    @Environment(Caller.self) private var caller

    var body: some View {
        let queue = caller.session.queue
        let followUps = queue.followUps()
        let emails = queue.emailsToSend()
        NavigationStack {
            List {
                section("Call back", followUps.filter { $0.kind == .call })
                section("Meetings", followUps.filter { $0.kind == .meeting })
                if !emails.isEmpty {
                    Section("Emails to send") {
                        ForEach(emails, id: \.record.id) { EmailRow(item: $0) }
                    }
                }
                section("No next step yet", followUps.filter { $0.kind == .noDate })
            }
            .overlay {
                if followUps.isEmpty, emails.isEmpty {
                    ContentUnavailableView(
                        "No follow-ups", systemImage: "calendar",
                        description: Text("Call backs, meetings and promised emails appear here."))
                }
            }
            .navigationTitle("Follow-ups")
        }
    }

    @ViewBuilder
    private func section(_ title: String, _ items: [CallQueue.FollowUp]) -> some View {
        if !items.isEmpty {
            Section(title) {
                ForEach(items) { item in
                    NavigationLink { ProspectDetail(id: item.prospect.id) } label: {
                        VStack(alignment: .leading) {
                            Text(item.prospect.contact ?? item.prospect.company).font(.headline)
                            Text(item.prospect.company).foregroundStyle(.secondary)
                            if let date = item.date {
                                Text(Script(now: .now).spoken(date)).font(.subheadline)
                            }
                        }
                    }
                }
            }
        }
    }
}

private struct EmailRow: View {
    @Environment(Caller.self) private var caller
    let item: (prospect: Prospect, record: CallRecord, due: Date)

    var body: some View {
        HStack {
            VStack(alignment: .leading) {
                Text(item.prospect.contact ?? item.prospect.company).font(.headline)
                Text("Send \(Script(now: .now).spoken(item.due))").font(.subheadline)
                if let email = item.prospect.email, let url = URL(string: "mailto:\(email)") {
                    Link(email, destination: url).font(.subheadline)
                } else {
                    Text("No email address in the list").font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
            Button("Sent") { caller.edit { $0.queue.setEmailSent(true, for: item.record.id) } }
                .buttonStyle(.bordered)
        }
    }
}

struct TodayView: View {
    @Environment(Caller.self) private var caller

    var body: some View {
        let queue = caller.session.queue
        let totals = queue.totals(on: .now)
        let today = queue.records.filter { Calendar.current.isDateInToday($0.date) }
        NavigationStack {
            List {
                Section {
                    total("Calls made", totals.calls)
                    total("Conversations", totals.conversations)
                    total("Interested", totals.interested)
                    total("Meetings booked", totals.meetings)
                    total("Left to call", queue.upNext(at: .now).count)
                }
                if !today.isEmpty {
                    Section("Today's calls") {
                        ForEach(today.reversed()) { record in
                            VStack(alignment: .leading) {
                                Text(queue.prospect(record.prospectID)?.company ?? "").font(.headline)
                                RecordRow(record: record)
                            }
                        }
                    }
                }
                if !queue.records.isEmpty {
                    ShareLink(
                        item: HistoryFile(csv: HistoryExport.csv(queue)),
                        preview: SharePreview("Call history")
                    ) { Label("Export all calls for Excel", systemImage: "square.and.arrow.up") }
                }
            }
            .navigationTitle("Today")
        }
    }

    private func total(_ title: String, _ value: Int) -> some View {
        LabeledContent(title) {
            Text("\(value)").font(.title2.bold()).monospacedDigit().foregroundStyle(.primary)
        }
    }
}

private struct HistoryFile: Transferable {
    let csv: String

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .commaSeparatedText) { Data($0.csv.utf8) }
            .suggestedFileName("Call history.csv")
    }
}

struct ProspectsView: View {
    @Environment(Caller.self) private var caller
    @State private var isImporting = false
    @State private var isErasing = false
    @State private var isAddingContacts = false
    @State private var message: String?
    @State private var search = ""

    private static let types =
        [.commaSeparatedText, .plainText] + [UTType(filenameExtension: "xlsx")].compactMap { $0 }

    var body: some View {
        let queue = caller.session.queue
        let shown = queue.prospects.filter {
            search.isEmpty || $0.company.localizedCaseInsensitiveContains(search)
                || $0.contact?.localizedCaseInsensitiveContains(search) == true
        }
        let unsaved = queue.prospects.filter { !$0.isPractice && $0.contactIdentifier == nil }
        NavigationStack {
            List {
                Section {
                    Button("Import Excel or CSV", systemImage: "square.and.arrow.down") {
                        isImporting = true
                    }
                    if !unsaved.isEmpty {
                        Button("Add \(unsaved.count) to iPhone contacts",
                            systemImage: "person.crop.circle.badge.plus") { addContacts(unsaved) }
                            .disabled(isAddingContacts)
                    }
                    if queue.prospects.contains(where: \.isPractice) {
                        Button("Remove practice companies", systemImage: "trash") {
                            caller.edit { $0.removePractice() }
                        }
                    }
                } footer: {
                    Text(message ?? "The list needs a Company column and a Phone column. Contacts go "
                        + "into a group called \(ContactGroup.name).")
                }
                Section("\(queue.prospects.count) prospects") {
                    ForEach(shown) { prospect in
                        NavigationLink { ProspectDetail(id: prospect.id) } label: {
                            VStack(alignment: .leading) {
                                Text(prospect.company).font(.headline)
                                Text([prospect.contact, statusText(prospect, queue)]
                                    .compactMap { $0 }.joined(separator: " · "))
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                if !queue.prospects.isEmpty {
                    Button("Erase list and history", role: .destructive) { isErasing = true }
                }
            }
            .searchable(text: $search)
            .navigationTitle("List")
            .fileImporter(isPresented: $isImporting, allowedContentTypes: Self.types) { read($0) }
            .confirmationDialog(
                "Erase every prospect, note and call?", isPresented: $isErasing,
                titleVisibility: .visible
            ) {
                Button("Erase everything", role: .destructive) {
                    caller.edit { $0.eraseEverything() }
                }
            } message: {
                Text("This cannot be undone. Export your calls first if you want to keep them.")
            }
        }
    }

    private func statusText(_ prospect: Prospect, _ queue: CallQueue) -> String {
        switch queue.status(of: prospect.id) {
        case .new: "Not called"
        case .retry(let attempts, _): "No answer, \(attempts) of \(CallQueue.maximumAttempts) tries"
        case .callBack(let date): "Call back \(Script(now: .now).spoken(date))"
        case .meeting: "Meeting booked"
        case .open: "Spoke, no next step"
        case .closed(let outcome): outcome.label
        }
    }

    private func read(_ choice: Result<URL, Error>) {
        do {
            let url = try choice.get()
            let isScoped = url.startAccessingSecurityScopedResource()
            defer { if isScoped { url.stopAccessingSecurityScopedResource() } }
            let result = try ListImporter.read(Data(contentsOf: url))
            var added = 0
            caller.edit { added = $0.queue.add(result.prospects) }
            let known = result.prospects.count - added
            message = "Added \(added)."
                + (known > 0 ? " \(known) were already in the list or marked do not call." : "")
                + (result.withoutPhone.isEmpty ? "" : " Left out for having no phone number: "
                    + result.withoutPhone.formatted() + ".")
        } catch {
            caller.report(error.localizedDescription)
        }
    }

    private func addContacts(_ prospects: [Prospect]) {
        isAddingContacts = true
        Task {
            defer { isAddingContacts = false }
            do {
                let added = try await Task.detached { try await ContactGroup.add(prospects) }.value
                caller.edit { session in
                    for (id, contact) in added { session.queue.setContactIdentifier(contact, for: id) }
                }
                message = "\(added.count) are in Contacts. New ones are in \(ContactGroup.name)."
            } catch {
                caller.report("Contacts were not added. Allow full access to Contacts for NextCall in "
                    + "Settings, then try again. (\(error.localizedDescription))")
            }
        }
    }
}

struct ProspectDetail: View {
    @Environment(Caller.self) private var caller
    let id: UUID

    var body: some View {
        ScrollView {
            if let prospect = caller.session.queue.prospect(id) {
                ProspectCard(prospect: prospect).padding()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
