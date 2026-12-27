import CallQueueCore
import SwiftUI

struct CallView: View {
    @Environment(Caller.self) private var caller

    var body: some View {
        NavigationStack {
            Group {
                if caller.session.phase == .idle || caller.session.current == nil {
                    StartView()
                } else if let prospect = caller.session.current {
                    ActiveCallView(prospect: prospect)
                }
            }
            .navigationTitle("Call")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

private struct StartView: View {
    @Environment(Caller.self) private var caller

    var body: some View {
        let queue = caller.session.queue
        let count = queue.upNext(at: .now).count
        VStack(spacing: 16) {
            Spacer()
            Text("\(count)").font(.system(size: 72, weight: .bold)).monospacedDigit()
            Text(count == 1 ? "prospect to call" : "prospects to call")
                .font(.title3).foregroundStyle(.secondary)
            if queue.prospects.isEmpty {
                Text("Import your list in the List tab, or try the loop with practice companies.")
                    .multilineTextAlignment(.center).foregroundStyle(.secondary)
                Button("Add practice companies") {
                    caller.edit { $0.queue.add(PracticeList.prospects) }
                }
                .buttonStyle(.bordered).controlSize(.large)
            } else if !caller.lastSpoken.isEmpty {
                Text(caller.lastSpoken).multilineTextAlignment(.center)
            }
            Spacer()
            Button { caller.start() } label: { BigLabel("Start calling", "phone.fill") }
                .buttonStyle(.borderedProminent).tint(.green).disabled(count == 0)
        }
        .padding()
    }
}

private struct ActiveCallView: View {
    @Environment(Caller.self) private var caller
    let prospect: Prospect

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // After a call the outcome comes first, so it needs no scrolling.
                    if caller.session.phase == .reporting {
                        VStack(alignment: .leading) {
                            Text(prospect.contact ?? prospect.company).font(.title2.bold())
                            if prospect.contact != nil {
                                Text(prospect.company).foregroundStyle(.secondary)
                            }
                        }
                        ReportForm().id(prospect.id)
                        Divider()
                    }
                    ProspectCard(prospect: prospect)
                }
                .padding()
            }
            VStack(spacing: 12) {
                VoiceBar()
                controls
            }
            .padding().background(.bar)
        }
    }

    @ViewBuilder private var controls: some View {
        switch caller.session.phase {
        case .ready:
            Button { caller.perform(.call) } label: { BigLabel("Call", "phone.fill") }
                .buttonStyle(.borderedProminent).tint(.green).accessibilityIdentifier("place-call")
            HStack {
                small("Back", "chevron.left", .previous)
                small("Skip", "forward.fill", .skip)
                small("Pause", "pause.fill", .pause)
                small("End", "stop.fill", .stop)
            }
        case .calling:
            Button { caller.finishCall() } label: { BigLabel("Call is over", "phone.down.fill") }
                .buttonStyle(.borderedProminent)
        case .reporting:
            Button("The call didn't go through") { caller.perform(.notPlaced) }
                .frame(minHeight: 44)
        case .paused:
            Button { caller.start() } label: { BigLabel("Resume", "play.fill") }
                .buttonStyle(.borderedProminent).tint(.green)
        case .idle: EmptyView()
        }
    }

    private func small(_ title: String, _ icon: String, _ command: VoiceCommand) -> some View {
        Button { caller.perform(command) } label: {
            VStack(spacing: 4) {
                Image(systemName: icon)
                Text(title).font(.caption)
            }
            .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.bordered)
    }
}

/// Shows what the app said and heard. Tap to talk without waiting for it to finish.
private struct VoiceBar: View {
    @Environment(Caller.self) private var caller

    var body: some View {
        let voice = caller.voice
        Button { voice.interrupt() } label: {
            HStack(spacing: 12) {
                Image(systemName: voice.isListening ? "mic.fill" : "speaker.wave.2.fill")
                    .foregroundStyle(voice.isListening ? .red : .secondary)
                    .symbolEffect(.pulse, isActive: voice.isListening)
                Text(voice.isListening
                    ? (voice.heard.isEmpty ? "Listening…" : voice.heard) : caller.lastSpoken)
                    .font(.subheadline).lineLimit(3).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .frame(minHeight: 44)
        }
        .foregroundStyle(.primary)
        .disabled(!voice.isEnabled || ![.ready, .reporting].contains(caller.session.phase))
        .accessibilityHint("Talk now")
    }
}

struct ProspectCard: View {
    @Environment(Caller.self) private var caller
    let prospect: Prospect

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(prospect.contact ?? "No contact name").font(.largeTitle.bold())
                .foregroundStyle(prospect.contact == nil ? .secondary : .primary)
            if let title = prospect.title { Text(title).font(.title3) }
            Text(prospect.company).font(.title2)
            Text(prospect.phone.display).font(.title3).monospacedDigit()
            ForEach([prospect.businessType, prospect.location, prospect.email].compactMap { $0 },
                id: \.self) { Text($0).foregroundStyle(.secondary) }
            if let notes = prospect.notes { Text(notes).padding(.top, 4) }
            let history = caller.session.queue.history(for: prospect.id)
            if !history.isEmpty {
                Divider()
                Text("Before").font(.headline)
                ForEach(history) { RecordRow(record: $0) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct RecordRow: View {
    let record: CallRecord

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(record.outcome.label).fontWeight(.semibold)
                Spacer()
                Text(record.date, format: .dateTime.month().day().hour().minute())
                    .foregroundStyle(.secondary)
            }
            if let note = record.note { Text(note) }
        }
        .font(.subheadline)
    }
}

private struct ReportForm: View {
    @Environment(Caller.self) private var caller
    @State private var typed = ""
    @State private var date = Calendar.current.startOfDay(for: .now.addingTimeInterval(86_400))

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("How did it go?").font(.headline)
            if let note = caller.session.draft.note { Text(note).foregroundStyle(.secondary) }
            if caller.session.question == .date {
                DatePicker("Call back on", selection: $date, in: Date.now..., displayedComponents: .date)
                Button { caller.log(CallReport(followUpOn: date)) } label: {
                    BigLabel("Save date", "calendar")
                }
                .buttonStyle(.borderedProminent)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150))], spacing: 8) {
                    ForEach(Outcome.allCases, id: \.self) { outcome in
                        Button { caller.log(CallReport(outcome: outcome)) } label: {
                            Text(outcome.label).frame(maxWidth: .infinity, minHeight: 36)
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
            HStack {
                TextField("Or type what happened", text: $typed, axis: .vertical)
                    .textFieldStyle(.roundedBorder)
                Button("Save") {
                    caller.hear(typed)
                    typed = ""
                }
                .disabled(typed.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
    }
}

struct BigLabel: View {
    private let title: String
    private let icon: String

    init(_ title: String, _ icon: String) {
        self.title = title
        self.icon = icon
    }

    var body: some View {
        Label(title, systemImage: icon).font(.title2.bold())
            .frame(maxWidth: .infinity, minHeight: 56)
    }
}
