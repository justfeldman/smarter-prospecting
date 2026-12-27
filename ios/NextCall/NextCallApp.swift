import SwiftUI

@main
struct NextCallApp: App {
    @State private var caller = Caller.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            TabView {
                CallView().tabItem { Label("Call", systemImage: "phone.fill") }
                FollowUpsView().tabItem { Label("Follow-ups", systemImage: "calendar") }
                TodayView().tabItem { Label("Today", systemImage: "chart.bar.fill") }
                ProspectsView().tabItem { Label("List", systemImage: "person.2.fill") }
            }
            .environment(caller)
            .alert("Something went wrong", isPresented: $caller.showsProblem) {
                Button("OK") {}
            } message: {
                Text(caller.problem ?? "")
            }
        }
        .onChange(of: scenePhase) { _, phase in caller.sceneChanged(to: phase) }
    }
}
