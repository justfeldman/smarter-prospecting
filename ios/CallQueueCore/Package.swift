// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "CallQueueCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "CallQueueCore", targets: ["CallQueueCore"])],
    dependencies: [
        .package(url: "https://github.com/weichsel/ZIPFoundation.git", from: "0.9.19")
    ],
    targets: [
        .target(name: "CallQueueCore", dependencies: ["ZIPFoundation"]),
        .testTarget(name: "CallQueueCoreTests", dependencies: ["CallQueueCore", "ZIPFoundation"]),
    ]
)
