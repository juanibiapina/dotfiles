import AppKit
import Foundation

struct DictateError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

private let applicationSupport = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support")
private let ownDirectory = applicationSupport.appendingPathComponent("Dictate")

private func readJSON(_ url: URL) -> [String: Any]? {
    guard let data = try? Data(contentsOf: url) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
}

private func writeJSON(_ object: [String: Any], to url: URL) throws {
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    let data = try JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted])
    try data.write(to: url, options: .atomic)
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
}

/// Sends a request and waits for the answer.
private func send(_ request: URLRequest) -> (status: Int, json: [String: Any]?, error: Error?) {
    var answer: (status: Int, json: [String: Any]?, error: Error?) = (0, nil, nil)
    let done = DispatchSemaphore(value: 0)
    URLSession.shared.dataTask(with: request) { data, response, error in
        defer { done.signal() }
        answer.status = (response as? HTTPURLResponse)?.statusCode ?? 0
        answer.error = error
        answer.json = data.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
    }.resume()
    done.wait()
    return answer
}

/// Dictate's own sign-in to Juan's Flow account, kept in
/// ~/Library/Application Support/Dictate/session.json.
///
/// It signs in the way the Wispr Flow desktop app 1.6.1898 does: the browser
/// signs in on wisprflow.ai with a device code, and Dictate polls the API for
/// the tokens. The account decides who issues them: WorkOS, or Supabase for
/// an account that Wispr has not moved to WorkOS yet. The dictation service
/// takes both, and Dictate refreshes them with the issuer.
enum Account {
    static let noSessionMessage = "No Flow sign-in. Choose Sign In to Flow in the Dictate menu."

    private static let sessionFile = ownDirectory.appendingPathComponent("session.json")
    private static let lock = NSLock()

    private static func session(_ json: [String: Any]?) -> [String: Any]? {
        guard let json = json,
              json["accessToken"] is String,
              json["refreshToken"] is String,
              json["userId"] is String,
              json["expiresAt"] is NSNumber else { return nil }
        return json
    }

    private static func savedSession() -> [String: Any]? {
        session(readJSON(sessionFile))
    }

    private static func expiry(_ session: [String: Any]) -> Double {
        (session["expiresAt"] as? NSNumber)?.doubleValue ?? 0
    }

    static var userID: String? {
        savedSession()?["userId"] as? String
    }

    static var email: String? {
        savedSession()?["email"] as? String
    }

    /// Seconds until the access token expires. Nil when there is no session.
    static var secondsUntilExpiry: Double? {
        savedSession().map { expiry($0) - Date().timeIntervalSince1970 }
    }

    /// Returns an access token that stays valid for at least a minute, and
    /// refreshes the session first when it needs to. Blocks on the network.
    static func accessToken() throws -> String {
        lock.lock()
        defer { lock.unlock() }

        guard let saved = savedSession() else {
            throw DictateError(noSessionMessage)
        }
        if expiry(saved) - Date().timeIntervalSince1970 > 60 {
            return saved["accessToken"] as! String
        }

        let oldRefreshToken = saved["refreshToken"] as! String
        let refreshed = try refresh(saved, refreshToken: oldRefreshToken)
        guard let accessToken = refreshed["access_token"] as? String else {
            throw DictateError("The sign-in service returned no access token.")
        }
        var refreshToken = oldRefreshToken
        if let newToken = refreshed["refresh_token"] as? String, !newToken.isEmpty {
            refreshToken = newToken
        }
        try writeJSON(try makeSession(accessToken: accessToken, refreshToken: refreshToken), to: sessionFile)
        return accessToken
    }

    /// Signs in through the browser and saves the session. Blocks for up to
    /// five minutes while Juan signs in.
    ///
    /// Read from the Wispr Flow app 1.6.1898 (search its main bundle for
    /// `pollDeviceCode` and `device_code`). `auto_signin=false` makes the
    /// login page show its form instead of handing over the browser's own
    /// session, so Dictate gets a session that nothing else holds.
    static func signIn() throws {
        let deviceCode = UUID().uuidString.lowercased()
        var login = URLComponents(string: "https://wisprflow.ai/login")!
        login.queryItems = [
            URLQueryItem(name: "device_code", value: deviceCode),
            URLQueryItem(name: "auto_signin", value: "false"),
            URLQueryItem(name: "skip_default_trial", value: "true"),
            URLQueryItem(name: "grant_weekly_bonus", value: "true"),
            URLQueryItem(name: "workos_capable", value: "true"),
        ]
        NSWorkspace.shared.open(login.url!)

        var poll = URLComponents(string: "https://api.wisprflow.ai/device/poll")!
        poll.queryItems = [URLQueryItem(name: "device_code", value: deviceCode)]
        var request = URLRequest(url: poll.url!)
        request.timeoutInterval = 8

        let deadline = Date().addingTimeInterval(5 * 60)
        while Date() < deadline {
            // Errors are ignored until the deadline: the network may drop for a moment.
            let answer = send(request)
            if answer.status == 200, let json = answer.json {
                switch json["status"] as? String {
                case "complete":
                    if let accessToken = json["access_token"] as? String,
                       let refreshToken = json["refresh_token"] as? String {
                        let session = try makeSession(accessToken: accessToken, refreshToken: refreshToken)
                        lock.lock()
                        defer { lock.unlock() }
                        try writeJSON(session, to: sessionFile)
                        return
                    }
                case "timeout":
                    throw DictateError("The sign-in in the browser timed out. Choose Sign In to Flow again.")
                default:
                    break
                }
            }
            Thread.sleep(forTimeInterval: 2)
        }
        throw DictateError("No sign-in in the browser within 5 minutes. Choose Sign In to Flow again.")
    }

    private static let unusableTokenMessage = "The Flow sign-in returned a token Dictate cannot use."

    /// Wispr's Supabase project takes this key from every client. It is in
    /// the Wispr Flow app and on wisprflow.ai, and it is not a secret.
    private static let supabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvZGprZnFod3J6cWp3a2ZudGhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MTk4ODQzMDcsImV4cCI6MjAzNTQ2MDMwN30.h6EeQ_6kqFeznH25icVUX0Szn9__kc8HoSXAsxxBWG8"

    /// Turns tokens into a session by the rules of the Wispr Flow app, which
    /// reads the user, email and expiry from the access token, and for WorkOS
    /// the client too.
    private static func makeSession(accessToken: String, refreshToken: String) throws -> [String: Any] {
        guard let claims = claims(accessToken),
              let issuer = claims["iss"] as? String,
              let expiresAt = (claims["exp"] as? NSNumber)?.doubleValue else {
            throw DictateError(unusableTokenMessage)
        }
        var session: [String: Any] = [
            "accessToken": accessToken,
            "refreshToken": refreshToken,
            "expiresAt": expiresAt,
        ]
        session["email"] = claims["email"] as? String
        if issuer.contains("supabase.co") {
            session["userId"] = claims["sub"] as? String
            // The issuer is the address of the Supabase sign-in service.
            session["refreshURL"] = issuer + "/token?grant_type=refresh_token"
        } else if issuer.contains("workos") {
            session["userId"] = claims["urn:wispr:user_external_id"] as? String
            let audience = claims["aud"] as? String ?? (claims["aud"] as? [String])?.first
            session["clientId"] = claims["client_id"] as? String ?? claims["azp"] as? String ?? audience
            guard session["clientId"] != nil else { throw DictateError(unusableTokenMessage) }
        }
        guard session["userId"] != nil else {
            log("sign-in token not usable: issuer \(issuer), claims \(claims.keys.sorted())")
            throw DictateError(unusableTokenMessage)
        }
        return session
    }

    private static func claims(_ token: String) -> [String: Any]? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var payload = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
        guard let data = Data(base64Encoded: payload) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private static func refresh(_ session: [String: Any], refreshToken: String) throws -> [String: Any] {
        var request: URLRequest
        var body = ["refresh_token": refreshToken]
        if let supabase = (session["refreshURL"] as? String).flatMap(URL.init(string:)) {
            request = URLRequest(url: supabase)
            request.setValue(supabaseKey, forHTTPHeaderField: "apikey")
        } else {
            request = URLRequest(url: URL(string: "https://api.workos.com/user_management/authenticate")!)
            body["grant_type"] = "refresh_token"
            body["client_id"] = session["clientId"] as? String ?? ""
        }
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let answer = send(request)
        if let error = answer.error {
            throw DictateError("Could not refresh the Flow sign-in: \(error.localizedDescription)")
        }
        if answer.status == 200, let json = answer.json {
            return json
        }
        // The Wispr Flow app treats these as a dead refresh token.
        if [400, 401, 403].contains(answer.status) {
            try? FileManager.default.removeItem(at: sessionFile)
            throw DictateError("The Flow sign-in expired. Choose Sign In to Flow in the Dictate menu.")
        }
        throw DictateError("Could not refresh the Flow sign-in (HTTP \(answer.status)).")
    }
}

/// What the dictation service needs to know about Juan. His Flow account
/// supplies it, and ~/.config/dictate/config.json overrides it. The last
/// values from the account are kept in Dictate's own folder, so a dictation
/// never waits for them after the first one.
struct Profile {
    var firstName = ""
    var lastName = ""
    var email = ""
    /// Language codes as Wispr Flow names them, such as "en" and "pt". Empty means detect.
    var languages: [String] = []
    /// Writing style for each kind of app: "work", "email", "personal" and "other".
    var styles: [String: String] = [:]
    /// How much the service edits the words: "none", "light", "medium" or "high".
    var cleanup = "light"
    var hotkey = "fn"
    var sounds = true

    private static let snapshotFile = ownDirectory.appendingPathComponent("profile.json")
    private static let configFile = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".config/dictate/config.json")

    static var hasSnapshot: Bool {
        FileManager.default.fileExists(atPath: snapshotFile.path)
    }

    /// Fetches the settings of the Flow account and saves them for `load`.
    /// Blocks on the network. A failure keeps the saved values.
    ///
    /// The Wispr Flow app reads the same two addresses. They take the access
    /// token alone, without "Bearer".
    static func refresh(accessToken: String) {
        func get(_ path: String) -> [String: Any]? {
            var request = URLRequest(url: URL(string: "https://api.wisprflow.ai/api/v1/user/" + path)!)
            request.timeoutInterval = 10
            request.setValue(accessToken, forHTTPHeaderField: "Authorization")
            let answer = send(request)
            guard answer.status == 200, let json = answer.json else {
                log("could not refresh the Flow settings: \(path) answered \(answer.error?.localizedDescription ?? "HTTP \(answer.status)")")
                return nil
            }
            return json
        }

        var snapshot = readJSON(snapshotFile) ?? [:]
        if let profile = get("profile") {
            snapshot["firstName"] = profile["first_name"]
            snapshot["lastName"] = profile["last_name"]
            snapshot["email"] = profile["email"]
        }
        if let preferences = get("preferences")?["preferences"] as? [String: Any] {
            snapshot["selectedLanguages"] = preferences["output_languages"]
            snapshot["personalizationStyles"] = preferences["personalization_styles"]
            snapshot["cleanup"] = preferences["auto_cleanup_level"]
        }
        if !snapshot.isEmpty {
            try? writeJSON(snapshot.filter { !($0.value is NSNull) }, to: snapshotFile)
        }
    }

    static func load() -> Profile {
        var profile = Profile()
        if let snapshot = readJSON(snapshotFile) {
            profile.firstName = snapshot["firstName"] as? String ?? ""
            profile.lastName = snapshot["lastName"] as? String ?? ""
            profile.email = snapshot["email"] as? String ?? ""
            profile.languages = snapshot["selectedLanguages"] as? [String] ?? []
            profile.styles = snapshot["personalizationStyles"] as? [String: String] ?? [:]
            profile.cleanup = snapshot["cleanup"] as? String ?? profile.cleanup
        }
        if profile.email.isEmpty { profile.email = Account.email ?? "" }

        if let config = readJSON(configFile) {
            profile.languages = config["languages"] as? [String] ?? profile.languages
            profile.styles = config["styles"] as? [String: String] ?? profile.styles
            profile.cleanup = config["cleanup"] as? String ?? profile.cleanup
            profile.hotkey = config["hotkey"] as? String ?? profile.hotkey
            profile.sounds = config["sounds"] as? Bool ?? profile.sounds
        }
        return profile
    }
}
