import Foundation

// The dictation service of Wispr Flow, as its desktop app 1.6.1898 calls it.
//
// The app opens a WebSocket at wss://inference.wisprflow.com/v1/dictation/ws
// with the access token as a bearer token. Every binary frame is one protobuf
// message of the flow_api.v1 package: the client sends `Request` and the
// server answers with `Response`. The first request holds `init` and
// `context`. The next ones hold audio as 16 kHz mono 16-bit PCM. The last one
// has `commit` set to TRUE. The server then sends one `Response` with `result`
// and closes the socket. A text frame is an error in JSON.
//
// The field numbers below come from the message definitions in the app.

struct Transcript {
    let text: String
    let audioSeconds: Double
}

/// The app that receives the text. The service formats the text for it.
struct TargetApp {
    var name = ""
    var bundleID = ""
}

private let languageNumbers: [String: Int] = [
    "af": 72, "am": 79, "ar": 16, "as": 95, "az": 49, "ba": 100, "be": 75, "bg": 37, "bn": 47,
    "bo": 92, "br": 54, "bs": 60, "ca": 14, "cs": 28, "cy": 42, "da": 30, "de": 5, "dech": 104,
    "el": 26, "en": 1, "enca": 105, "engb": 2, "es": 6, "et": 52, "eu": 55, "fa": 45, "fi": 22,
    "fo": 83, "fr": 9, "gl": 64, "gu": 78, "ha": 99, "haw": 97, "he": 24, "hi": 20, "hien": 21,
    "hr": 36, "ht": 84, "hu": 31, "hy": 57, "id": 19, "is": 56, "it": 18, "ja": 10, "jv": 101,
    "ka": 74, "kk": 61, "km": 68, "kn": 51, "ko": 8, "la": 39, "lb": 90, "ln": 98, "lo": 81,
    "lt": 38, "lv": 46, "mg": 94, "mi": 40, "mk": 53, "ml": 41, "mn": 59, "mr": 65, "ms": 27,
    "mt": 88, "my": 91, "ne": 58, "nl": 15, "nn": 87, "no": 33, "oc": 73, "pa": 66, "pl": 13,
    "ps": 85, "pt": 11, "ro": 29, "ru": 7, "sa": 89, "sd": 77, "si": 67, "sk": 43, "sl": 50,
    "sn": 69, "so": 71, "sq": 62, "sr": 48, "su": 102, "sv": 17, "sw": 63, "ta": 32, "te": 44,
    "tg": 76, "th": 34, "tk": 86, "tl": 93, "tr": 12, "tt": 96, "uk": 25, "ur": 35, "uz": 82,
    "vi": 23, "yi": 80, "yo": 70, "yue": 103, "zh": 4, "zhcn": 3,
]

private let styleNumbers = ["formal": 1, "casual": 2, "veryCasual": 3, "excited": 4]

/// The version that Dictate reports. The service is told the version of the
/// installed Wispr Flow app, or the version this code was written against.
private let clientVersion: [Int] = {
    let installed = NSDictionary(contentsOfFile: "/Applications/Wispr Flow.app/Contents/Info.plist")?["CFBundleShortVersionString"] as? String
    let numbers = (installed ?? "").split(separator: ".").compactMap { Int($0) }
    return numbers.count == 3 ? numbers : [1, 6, 1898]
}()

private func firstRequest(profile: Profile, userID: String, requestID: String, app: TargetApp) -> Data {
    var request = ProtoWriter()
    request.message(1) { initMessage in
        initMessage.message(1) { metadata in
            metadata.string(1, userID)
            metadata.string(2, sessionID)
            metadata.string(3, requestID)
            metadata.int(4, 1) // audio_encoding: WAV, which means raw PCM
            metadata.int(5, 1) // environment: PRODUCTION
            metadata.message(6) { client in
                client.string(1, "Wispr Flow")
                client.int(2, 1) // platform: MACOS
                client.message(3) { version in
                    version.int(1, clientVersion[0])
                    version.int(2, clientVersion[1])
                    version.int(3, clientVersion[2])
                }
            }
        }
        initMessage.message(2) { preferences in
            preferences.message(1) { user in
                user.string(1, profile.firstName)
                user.string(2, profile.lastName)
                user.string(3, profile.email)
            }
            preferences.packedInts(2, profile.languages.compactMap { languageNumbers[$0.lowercased()] })
            preferences.message(5) { style in
                style.message(1) { general in
                    general.int(1, styleNumbers[profile.styles["other"] ?? ""] ?? 0)
                    general.int(2, styleNumbers[profile.styles["personal"] ?? ""] ?? 0)
                    general.int(3, styleNumbers[profile.styles["work"] ?? ""] ?? 0)
                    general.int(4, styleNumbers[profile.styles["email"] ?? ""] ?? 0)
                }
                // editing_strength: VERBATIM 1, LIGHT 2, MEDIUM 3. The app maps
                // its cleanup levels to them this way.
                style.int(5, profile.cleanup == "high" ? 3 : profile.cleanup == "medium" ? 2 : 1)
            }
        }
    }
    request.message(2) { context in
        context.message(1) { target in
            target.string(1, app.name)
            target.string(2, app.bundleID)
        }
    }
    request.int(4, 2) // commit: FALSE
    return request.data
}

private func audioRequest(_ audio: Data, commit: Bool) -> Data {
    var request = ProtoWriter()
    if !audio.isEmpty {
        request.message(3) { payload in
            payload.message(1) { packets in
                packets.bytes(1, audio)
            }
        }
    }
    request.int(4, commit ? 1 : 2)
    return request.data
}

/// One id for each run of Dictate, as the app has one for each launch.
private let sessionID = UUID().uuidString.lowercased()

/// One dictation: audio goes in while Juan speaks, and the text comes back
/// after `commit`. `completion` runs once, on the main queue.
final class DictationStream {
    private let task: URLSessionWebSocketTask
    private let completion: (Result<Transcript, DictateError>) -> Void
    private var finished = false
    private var deadline: DispatchWorkItem?

    init(accessToken: String, userID: String, profile: Profile, app: TargetApp,
         completion: @escaping (Result<Transcript, DictateError>) -> Void) {
        var request = URLRequest(url: URL(string: "wss://inference.wisprflow.com/v1/dictation/ws")!)
        request.timeoutInterval = 10
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("false", forHTTPHeaderField: "disable-formatting")
        self.task = URLSession.shared.webSocketTask(with: request)
        self.task.maximumMessageSize = 4 * 1024 * 1024
        self.completion = completion

        task.resume()
        send(firstRequest(profile: profile, userID: userID, requestID: UUID().uuidString.lowercased(), app: app))
        receive()
    }

    /// Sends 16 kHz mono 16-bit PCM audio.
    func send(audio: Data) {
        send(audioRequest(audio, commit: false))
    }

    /// Ends the audio. The text arrives through `completion`.
    func commit() {
        send(audioRequest(Data(), commit: true))
        let deadline = DispatchWorkItem { [weak self] in
            self?.finish(.failure(DictateError("The dictation service did not answer in time.")))
        }
        self.deadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: deadline)
    }

    func cancel() {
        DispatchQueue.main.async {
            self.finished = true
            self.deadline?.cancel()
            self.task.cancel(with: .normalClosure, reason: nil)
        }
    }

    private func send(_ data: Data) {
        task.send(.data(data)) { [weak self] error in
            if let error = error {
                self?.finish(.failure(DictateError("Could not reach the dictation service: \(error.localizedDescription)")))
            }
        }
    }

    private func receive() {
        task.receive { [weak self] message in
            guard let self = self else { return }
            switch message {
            case .failure(let error):
                let status = (self.task.response as? HTTPURLResponse)?.statusCode
                if status == 401 {
                    self.finish(.failure(DictateError("The dictation service rejected the Flow sign-in.")))
                } else {
                    self.finish(.failure(DictateError("The dictation service closed the connection: \(error.localizedDescription)")))
                }
            case .success(.string(let text)):
                let json = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]
                if json?["type"] as? String == "error" {
                    self.finish(.failure(DictateError("The dictation service failed: \(json?["code"] as? String ?? "UNKNOWN")")))
                } else {
                    self.receive()
                }
            case .success(.data(let data)):
                guard let response = ProtoMessage(data) else {
                    self.finish(.failure(DictateError("The dictation service sent an answer that Dictate cannot read.")))
                    return
                }
                guard let result = response.message(1) else {
                    self.receive() // a heartbeat or a progress report
                    return
                }
                self.finish(Self.transcript(from: result))
            @unknown default:
                self.receive()
            }
        }
    }

    private static func transcript(from result: ProtoMessage) -> Result<Transcript, DictateError> {
        if result.int(5) == 2 { // status: ERROR
            return .failure(DictateError("The dictation service could not transcribe the audio."))
        }
        let output = result.message(1)
        let duration = result.message(2)
        let seconds = Double(duration?.int(1) ?? 0) + Double(duration?.int(2) ?? 0) / 1e9
        return .success(Transcript(text: output?.string(2) ?? "", audioSeconds: seconds))
    }

    private func finish(_ result: Result<Transcript, DictateError>) {
        DispatchQueue.main.async {
            guard !self.finished else { return }
            self.finished = true
            self.deadline?.cancel()
            self.task.cancel(with: .normalClosure, reason: nil)
            self.completion(result)
        }
    }
}
