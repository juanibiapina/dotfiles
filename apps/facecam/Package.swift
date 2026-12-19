// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "Facecam",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(name: "Facecam"),
    ]
)
