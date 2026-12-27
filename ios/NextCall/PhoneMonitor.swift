import CallKit
import Foundation

/// Follows the state of phone calls. iOS tells the app only that a call exists, never who it is
/// with, and says nothing while the app is suspended.
@MainActor
final class PhoneMonitor: NSObject, CXCallObserverDelegate {
    var onEnd: ((TimeInterval?) -> Void)?
    private(set) var sawCall = false
    private var connected: Date?
    private(set) var duration: TimeInterval?
    private let observer = CXCallObserver()

    override init() {
        super.init()
        observer.setDelegate(self, queue: .main)
    }

    var isOnCall: Bool { observer.calls.contains { !$0.hasEnded } }

    func reset() {
        sawCall = false
        connected = nil
        duration = nil
    }

    nonisolated func callObserver(_ observer: CXCallObserver, callChanged call: CXCall) {
        let (isConnected, hasEnded) = (call.hasConnected, call.hasEnded)
        MainActor.assumeIsolated {
            sawCall = true
            if isConnected, !hasEnded, connected == nil { connected = .now }
            guard hasEnded else { return }
            duration = connected.map { Date.now.timeIntervalSince($0) }
            onEnd?(duration)
        }
    }
}
