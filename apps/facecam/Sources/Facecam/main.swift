// Facecam shows the webcam, mirrored, in a window with no visible title bar
// that stays above other windows. AeroSpace floats it (see aerospace.toml),
// so its keys move it between workspaces and monitors. OBS captures the whole
// display, so the stream shows the webcam where it is on screen.
//
// Drag the picture to move the window; drag its edges to resize it.
// Right-click for the camera list. The window remembers its frame.

import AppKit
import AVFoundation

let preferredCamera = "C922"
let defaultWidthShare: CGFloat = 0.315  // the share of the display the OBS webcam source covered

final class CameraView: NSView {
    let session = AVCaptureSession()
    private let preview: AVCaptureVideoPreviewLayer

    override init(frame: NSRect) {
        preview = AVCaptureVideoPreviewLayer(session: session)
        super.init(frame: frame)
        wantsLayer = true
        layer = CALayer()
        layer?.backgroundColor = NSColor.black.cgColor
        preview.videoGravity = .resizeAspectFill
        preview.frame = bounds
        preview.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]
        layer?.addSublayer(preview)
    }

    required init?(coder: NSCoder) { fatalError() }

    // The window moves when dragged anywhere on the picture.
    override var mouseDownCanMoveWindow: Bool { true }

    static func cameras() -> [AVCaptureDevice] {
        AVCaptureDevice.DiscoverySession(
            deviceTypes: [.external, .builtInWideAngleCamera],
            mediaType: .video,
            position: .unspecified
        ).devices
    }

    func use(_ device: AVCaptureDevice) {
        session.beginConfiguration()
        session.inputs.forEach { session.removeInput($0) }
        if let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) {
            session.addInput(input)
        }
        session.commitConfiguration()
        if let connection = preview.connection, connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = true
        }
        UserDefaults.standard.set(device.localizedName, forKey: "camera")
        if !session.isRunning { session.startRunning() }
    }

    func startPreferred() {
        let all = Self.cameras()
        let saved = UserDefaults.standard.string(forKey: "camera") ?? preferredCamera
        let device = all.first { $0.localizedName.contains(saved) }
            ?? all.first { $0.localizedName.contains(preferredCamera) }
            ?? all.first
        if let device { use(device) }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    var window: NSWindow!
    var camera: CameraView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let appMenu = NSMenu()
        appMenu.addItem(NSMenuItem(title: "Quit Facecam", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        let appItem = NSMenuItem()
        appItem.submenu = appMenu
        NSApp.mainMenu = NSMenu()
        NSApp.mainMenu?.addItem(appItem)

        let screen = NSScreen.screens.first!.visibleFrame
        let width = (screen.width * defaultWidthShare).rounded()
        let height = (width * 9 / 16).rounded()
        let frame = NSRect(x: screen.maxX - width, y: screen.minY, width: width, height: height)

        // A titled window, with its title bar hidden, so AeroSpace sees a
        // standard window it can manage; a borderless one it ignores.
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.title = "Facecam"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        for button in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            window.standardWindowButton(button)?.isHidden = true
        }
        window.level = .floating
        window.isMovableByWindowBackground = true
        window.backgroundColor = .black
        window.contentAspectRatio = NSSize(width: 16, height: 9)
        window.minSize = NSSize(width: 160, height: 90)
        window.setFrameAutosaveName("Facecam")

        camera = CameraView(frame: NSRect(origin: .zero, size: window.frame.size))
        camera.autoresizingMask = [.width, .height]
        let menu = NSMenu()
        menu.delegate = self
        camera.menu = menu
        window.contentView = camera
        window.makeKeyAndOrderFront(nil)

        AVCaptureDevice.requestAccess(for: .video) { granted in
            DispatchQueue.main.async {
                if granted { self.camera.startPreferred() }
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let current = (camera.session.inputs.first as? AVCaptureDeviceInput)?.device.uniqueID
        for device in CameraView.cameras() {
            let item = NSMenuItem(title: device.localizedName, action: #selector(pickCamera(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = device
            item.state = device.uniqueID == current ? .on : .off
            menu.addItem(item)
        }
    }

    @objc func pickCamera(_ sender: NSMenuItem) {
        if let device = sender.representedObject as? AVCaptureDevice { camera.use(device) }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
