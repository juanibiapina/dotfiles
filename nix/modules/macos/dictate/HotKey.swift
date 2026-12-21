import AppKit
import Carbon.HIToolbox

private let keyCodes: [String: Int] = [
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
    "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
    "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34,
    "p": 35, "return": 36, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44,
    "n": 45, "m": 46, ".": 47, "tab": 48, "space": 49, "`": 50, "delete": 51, "escape": 53,
    "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101,
    "f10": 109, "f11": 103, "f12": 111, "f13": 105, "f14": 107, "f15": 113, "f16": 106, "f17": 64,
    "f18": 79, "f19": 80, "f20": 90,
]

private let modifierMasks: [String: Int] = [
    "cmd": cmdKey, "opt": optionKey, "alt": optionKey, "ctrl": controlKey, "shift": shiftKey,
]

/// The Fn key alone as a shortcut, as Wispr Flow uses it. Carbon hot keys
/// cannot be a modifier alone, so this watches modifier changes in every app.
final class FnKey {
    private var monitor: Any?
    private var isDown = false

    init(onPress: @escaping () -> Void, onRelease: @escaping () -> Void) {
        monitor = NSEvent.addGlobalMonitorForEvents(matching: .flagsChanged) { [weak self] event in
            guard let self = self, event.keyCode == 63 else { return } // 63 is the Fn key
            let down = event.modifierFlags.contains(.function)
            guard down != self.isDown else { return }
            self.isDown = down
            if down { onPress() } else { onRelease() }
        }
    }

    deinit {
        if let monitor = monitor { NSEvent.removeMonitor(monitor) }
    }
}

/// Sees every key press and modifier change before the app in front does,
/// and can keep one from it. Needs the Accessibility permission.
final class KeyTap {
    private static var swallow: (Int, CGEventFlags?) -> Bool = { _, _ in false }
    private static var port: CFMachPort?

    /// `swallow` gets the key code, and the modifiers when the event is a
    /// modifier change. It returns true to keep the event from the app in
    /// front. Returns false when macOS refuses the tap.
    static func install(swallow: @escaping (Int, CGEventFlags?) -> Bool) -> Bool {
        guard port == nil else { return true }
        self.swallow = swallow
        port = CGEvent.tapCreate(
            tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap,
            eventsOfInterest: CGEventMask(1 << CGEventType.keyDown.rawValue | 1 << CGEventType.flagsChanged.rawValue),
            callback: { _, type, event, _ in
                if type == .keyDown || type == .flagsChanged {
                    let keyCode = Int(event.getIntegerValueField(.keyboardEventKeycode))
                    let swallowed = KeyTap.swallow(keyCode, type == .flagsChanged ? event.flags : nil)
                    return swallowed ? nil : Unmanaged.passUnretained(event)
                }
                // macOS turns a tap off when it is slow or the user input is protected.
                log("macOS turned the key tap off (event type \(type.rawValue)); turning it on again")
                if let port = KeyTap.port { CGEvent.tapEnable(tap: port, enable: true) }
                return Unmanaged.passUnretained(event)
            }, userInfo: nil)
        guard let port = port else { return false }
        CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, port, 0), .commonModes)
        return true
    }
}

/// A key with modifiers as a shortcut that works in every app. macOS asks for
/// no privacy permission for it.
final class HotKey {
    private static var registered: [UInt32: HotKey] = [:]
    private static var handlerInstalled = false

    private let id: UInt32
    private var reference: EventHotKeyRef?
    private let onPress: () -> Void
    private let onRelease: () -> Void

    /// `shortcut` is key names joined with "+", such as "ctrl+opt+space".
    /// Returns nil when the shortcut is not valid or macOS refuses it.
    init?(_ shortcut: String, onPress: @escaping () -> Void, onRelease: @escaping () -> Void = {}) {
        var keyCode: Int?
        var modifiers = 0
        for name in shortcut.lowercased().split(separator: "+").map(String.init) {
            if let mask = modifierMasks[name] {
                modifiers |= mask
            } else if let code = keyCodes[name], keyCode == nil {
                keyCode = code
            } else {
                return nil
            }
        }
        guard let code = keyCode else { return nil }

        Self.installHandler()
        id = (Self.registered.keys.max() ?? 0) + 1
        self.onPress = onPress
        self.onRelease = onRelease
        let status = RegisterEventHotKey(
            UInt32(code), UInt32(modifiers), EventHotKeyID(signature: 0x4443_5454, id: id),
            GetApplicationEventTarget(), 0, &reference)
        guard status == noErr else { return nil }
        Self.registered[id] = self
    }

    func unregister() {
        if let reference = reference {
            UnregisterEventHotKey(reference)
        }
        reference = nil
        Self.registered[id] = nil
    }

    private static func installHandler() {
        guard !handlerInstalled else { return }
        handlerInstalled = true
        var events = [
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased)),
        ]
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var hotKeyID = EventHotKeyID()
            GetEventParameter(
                event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil,
                MemoryLayout<EventHotKeyID>.size, nil, &hotKeyID)
            guard let hotKey = HotKey.registered[hotKeyID.id] else { return noErr }
            if GetEventKind(event) == UInt32(kEventHotKeyPressed) {
                hotKey.onPress()
            } else {
                hotKey.onRelease()
            }
            return noErr
        }, events.count, &events, nil, nil)
    }
}
