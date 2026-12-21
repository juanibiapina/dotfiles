import AVFoundation
import AppKit

/// The menu bar app. It has no window.
///
/// The shortcut works as in Wispr Flow. Hold it, speak and release it. Press
/// space while holding it to keep recording with free hands, and press the
/// shortcut again to stop. Escape cancels. The text goes to the clipboard, and
/// Dictate pastes it into the app in front when it has the Accessibility
/// permission.
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private enum State { case idle, recording, transcribing }

    /// A press shorter than this is a slip of the finger, and nothing is sent.
    private static let shortestHoldSeconds = 0.3
    /// The recording goes on this long after Juan stops it, so the last word is whole.
    private static let tailSeconds = 0.15
    private static let longestRecordingSeconds = 15.0 * 60

    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let recorder = Recorder()
    private var profile = Profile.load()
    private var hotKey: AnyObject?
    private var escapeKey: HotKey?

    private var state = State.idle { didSet { showState() } }
    /// Changes when a dictation starts or is cancelled, so late answers are dropped.
    private var dictation = 0
    private var stream: DictationStream?
    /// Audio recorded before the connection to the service was open.
    private var waitingAudio: [Data] = []
    private var pressedAt = Date.distantPast
    private var shortcutIsDown = false
    /// True after space made the recording go on with free hands.
    private var locked = false
    private var lastTranscript = ""
    private var notice = ""
    /// True while a sign-in waits for Juan in the browser.
    private var signingIn = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu
        showState()

        installHotKey()
        if hotKey == nil {
            notice = "The shortcut \(profile.hotkey) is not available."
        }
        askForPermissions()
        log("started, shortcut \(profile.hotkey)")
    }

    // MARK: Shortcut

    private func installHotKey() {
        let onPress = { [weak self] in self?.pressed() ?? () }
        let onRelease = { [weak self] in self?.released() ?? () }
        if profile.hotkey.lowercased() == "fn" {
            hotKey = FnKey(onPress: onPress, onRelease: onRelease)
        } else {
            hotKey = HotKey(profile.hotkey, onPress: onPress, onRelease: onRelease)
        }
    }

    /// Asks once for what Dictate needs: the microphone, and Accessibility to
    /// paste and to keep the shortcut keys from the app in front.
    private func askForPermissions() {
        if AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .audio) { _ in }
        }
        guard !AXIsProcessTrusted() else {
            installKeyTap()
            return
        }
        askForAccessibility()
        Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] timer in
            guard AXIsProcessTrusted() else { return }
            timer.invalidate()
            log("Accessibility granted")
            self?.installKeyTap()
        }
    }

    private func pressed() {
        shortcutIsDown = true
        log("shortcut down")
        switch state {
        case .idle:
            pressedAt = Date()
            start()
        case .recording:
            if locked { stop() }
        case .transcribing:
            break
        }
    }

    private func released() {
        shortcutIsDown = false
        log("shortcut up")
        guard state == .recording, !locked else { return }
        if Date().timeIntervalSince(pressedAt) < Self.shortestHoldSeconds {
            cancel()
        } else {
            stop()
        }
    }

    private func swallowKey(_ keyCode: Int, _ modifiers: CGEventFlags?) -> Bool {
        if let modifiers = modifiers {
            // The Fn key: apps that see it open the emoji picker, whatever
            // the keyboard setting says, until they are restarted.
            guard keyCode == 63, profile.hotkey.lowercased() == "fn" else { return false }
            let down = modifiers.contains(.maskSecondaryFn)
            if down != shortcutIsDown {
                if down { pressed() } else { released() }
            }
            return true
        }
        // Space, pressed while the shortcut is down, locks the recording on.
        guard keyCode == 49, state == .recording, shortcutIsDown else { return false }
        if !locked {
            locked = true
            play("lock")
        }
        return true
    }

    /// Takes over the Fn key from the monitor in `FnKey`, which would see
    /// nothing after the tap keeps the key from other apps.
    private func installKeyTap() {
        guard KeyTap.install(swallow: { [weak self] keyCode, modifiers in self?.swallowKey(keyCode, modifiers) ?? false }) else {
            log("could not watch the keyboard")
            return
        }
        if hotKey is FnKey { hotKey = nil }
    }

    // MARK: Dictation

    private func start() {
        guard state == .idle else { return }
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized:
            break
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { _ in }
            notice = "Allow the microphone, then use the shortcut again."
            return
        default:
            fail("Dictate may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone.")
            return
        }

        profile = Profile.load()
        let front = NSWorkspace.shared.frontmostApplication
        let app = TargetApp(name: front?.localizedName ?? "", bundleID: front?.bundleIdentifier ?? "")
        do {
            try recorder.start { [weak self] audio in self?.recorded(audio) }
        } catch {
            fail("\(error)")
            return
        }

        dictation += 1
        let current = dictation
        notice = ""
        state = .recording
        locked = false
        play("start")
        escapeKey = HotKey("escape", onPress: { [weak self] in self?.cancel() })
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.longestRecordingSeconds) { [weak self] in
            if self?.dictation == current, self?.state == .recording { self?.stop() }
        }

        var profile = self.profile
        DispatchQueue.global(qos: .userInitiated).async {
            let token = Result { try Account.accessToken() }
            if case .success(let accessToken) = token {
                if Profile.hasSnapshot {
                    // Settings changed on another device apply from the next dictation.
                    DispatchQueue.global(qos: .utility).async { Profile.refresh(accessToken: accessToken) }
                } else {
                    Profile.refresh(accessToken: accessToken)
                    profile = Profile.load()
                }
            }
            let settings = profile
            DispatchQueue.main.async {
                guard self.dictation == current else { return }
                guard case .success(let accessToken) = token, let userID = Account.userID else {
                    if case .failure(let error) = token { self.fail("\(error)") } else { self.fail(Account.noSessionMessage) }
                    return
                }
                let stream = DictationStream(accessToken: accessToken, userID: userID, profile: settings, app: app) { result in
                    if self.dictation == current { self.finished(result) }
                }
                self.stream = stream
                self.waitingAudio.forEach(stream.send(audio:))
                self.waitingAudio = []
                if self.state == .transcribing { stream.commit() }
            }
        }
    }

    private func recorded(_ audio: Data) {
        guard state == .recording else { return }
        if let stream = stream {
            stream.send(audio: audio)
        } else {
            waitingAudio.append(audio)
        }
    }

    private func stop() {
        guard state == .recording else { return }
        let current = dictation
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.tailSeconds) {
            guard self.dictation == current, self.state == .recording else { return }
            self.recorder.stop()
            self.play("stop")
            // Audio that the recorder already handed over is in the main queue
            // before this block.
            DispatchQueue.main.async {
                guard self.dictation == current, self.state == .recording else { return }
                self.state = .transcribing
                self.stream?.commit()
            }
        }
    }

    private func cancel() {
        guard state != .idle else { return }
        log("cancelled")
        reset()
    }

    private func finished(_ result: Result<Transcript, DictateError>) {
        switch result {
        case .success(let transcript):
            log(String(format: "transcribed %.1f s of audio into %d characters", transcript.audioSeconds, transcript.text.count))
            reset()
            if transcript.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                notice = "Dictate heard no words."
            } else {
                lastTranscript = transcript.text
                deliver(transcript.text)
            }
        case .failure(let error):
            fail(error.description)
        }
    }

    private func fail(_ message: String) {
        log("failed: \(message)")
        reset()
        notice = message
        if profile.sounds { NSSound(named: "Basso")?.play() }
    }

    private func reset() {
        dictation += 1
        if state == .recording { recorder.stop() }
        stream?.cancel()
        stream = nil
        waitingAudio = []
        escapeKey?.unregister()
        escapeKey = nil
        state = .idle
    }

    /// Plays "start", "stop" or "lock" from the app bundle. sounds.py makes them.
    private func play(_ name: String) {
        guard profile.sounds, let url = Bundle.main.url(forResource: name, withExtension: "wav") else { return }
        NSSound(contentsOf: url, byReference: true)?.play()
    }

    // MARK: Text

    private func deliver(_ text: String) {
        copy(text)
        // Posting keys without the Accessibility permission does nothing, and
        // can make macOS ask for the permission. So Dictate only checks.
        guard AXIsProcessTrusted() else {
            log("not pasted: no Accessibility permission")
            notice = "The text is on the clipboard. Paste it with ⌘V."
            return
        }
        let source = CGEventSource(stateID: .combinedSessionState)
        for keyDown in [true, false] {
            let event = CGEvent(keyboardEventSource: source, virtualKey: 9, keyDown: keyDown) // the V key
            event?.flags = .maskCommand
            event?.post(tap: .cghidEventTap)
        }
    }

    private func copy(_ text: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }

    // MARK: Menu bar

    private func showState() {
        let symbol: String
        switch state {
        case .idle: symbol = "mic"
        case .recording: symbol = "mic.fill"
        case .transcribing: symbol = "ellipsis"
        }
        let image = NSImage(systemSymbolName: symbol, accessibilityDescription: "Dictate")
        image?.isTemplate = true
        statusItem.button?.image = image
        statusItem.button?.contentTintColor = state == .recording ? .systemRed : nil
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        func add(_ title: String, _ action: Selector?) {
            let item = menu.addItem(withTitle: title, action: action, keyEquivalent: "")
            item.target = self
        }

        switch state {
        case .idle: add("Start Dictation (\(profile.hotkey))", #selector(toggle))
        case .recording: add("Stop Dictation (\(profile.hotkey))", #selector(toggle))
        case .transcribing: add("Transcribing…", nil)
        }
        if state != .idle {
            add("Cancel (escape)", #selector(cancelFromMenu))
        }
        if !notice.isEmpty {
            add(notice, nil)
        }
        if Account.userID == nil {
            menu.addItem(.separator())
            if signingIn {
                add("Waiting for Sign-In in the Browser…", nil)
            } else {
                add("Sign In to Flow…", #selector(signIn))
            }
        }
        menu.addItem(.separator())
        add("Copy Last Dictation", lastTranscript.isEmpty ? nil : #selector(copyLast))
        if !AXIsProcessTrusted() {
            add("Paste Automatically…", #selector(askForAccessibility))
        }
        menu.addItem(.separator())
        add("Quit Dictate", #selector(quit))
    }

    @objc private func toggle() {
        if state == .idle {
            start()
            locked = state == .recording
        } else {
            stop()
        }
    }

    @objc private func cancelFromMenu() {
        cancel()
    }

    @objc private func signIn() {
        guard !signingIn else { return }
        signingIn = true
        notice = ""
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try Account.signIn() }
            DispatchQueue.main.async {
                self.signingIn = false
                switch result {
                case .success:
                    log("signed in")
                    self.notice = "Signed in as \(Account.email ?? "unknown account")."
                case .failure(let error):
                    log("sign-in failed: \(error)")
                    self.notice = "\(error)"
                }
            }
        }
    }

    @objc private func copyLast() {
        copy(lastTranscript)
    }

    @objc private func askForAccessibility() {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        AXIsProcessTrustedWithOptions(options)
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }
}

func log(_ message: String) {
    let formatter = ISO8601DateFormatter()
    print("\(formatter.string(from: Date())) \(message)")
    fflush(stdout)
}
