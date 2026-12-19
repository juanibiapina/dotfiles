// Facecam shows the webcam in a borderless window that floats above every
// other window, in the bottom right corner of the main display. OBS captures
// the whole display, so the stream shows the webcam where it is on screen.
//
// Drag the window to move it; drag its edges to resize it. Right-click for
// the camera list, a display to move it to, and Quit. The window remembers
// its frame.

import AppKit
import AVFoundation

let preferredCamera = "C922"
let defaultWidthShare: CGFloat = 0.315  // the share of the display the OBS webcam source covered

final class Panel: NSPanel {
    override var canBecomeKey: Bool { true }
}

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
        // Show the picture as viewers saw it in OBS, without mirroring.
        if let connection = preview.connection, connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = false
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
    var panel: Panel!
    var camera: CameraView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let screen = NSScreen.screens.first!.visibleFrame
        let width = (screen.width * defaultWidthShare).rounded()
        let height = (width * 9 / 16).rounded()
        let frame = NSRect(x: screen.maxX - width, y: screen.minY, width: width, height: height)

        panel = Panel(
            contentRect: frame,
            styleMask: [.borderless, .resizable, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        panel.isMovableByWindowBackground = true
        panel.hidesOnDeactivate = false
        panel.hasShadow = false
        panel.backgroundColor = .black
        panel.contentAspectRatio = NSSize(width: 16, height: 9)
        panel.minSize = NSSize(width: 160, height: 90)
        panel.setFrameAutosaveName("Facecam")

        camera = CameraView(frame: NSRect(origin: .zero, size: panel.frame.size))
        camera.autoresizingMask = [.width, .height]
        let menu = NSMenu()
        menu.delegate = self
        camera.menu = menu
        panel.contentView = camera
        panel.orderFrontRegardless()

        AVCaptureDevice.requestAccess(for: .video) { granted in
            DispatchQueue.main.async {
                if granted { self.camera.startPreferred() }
            }
        }
    }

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
        menu.addItem(.separator())
        for screen in NSScreen.screens {
            let item = NSMenuItem(title: "Move to \(screen.localizedName)", action: #selector(moveToScreen(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = screen
            item.state = screen == panel.screen ? .on : .off
            menu.addItem(item)
        }
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Facecam", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    @objc func pickCamera(_ sender: NSMenuItem) {
        if let device = sender.representedObject as? AVCaptureDevice { camera.use(device) }
    }

    // Puts the window in the bottom right corner of the screen.
    @objc func moveToScreen(_ sender: NSMenuItem) {
        guard let screen = sender.representedObject as? NSScreen else { return }
        let frame = screen.visibleFrame
        let size = panel.frame.size
        panel.setFrameOrigin(NSPoint(x: frame.maxX - size.width, y: frame.minY))
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
