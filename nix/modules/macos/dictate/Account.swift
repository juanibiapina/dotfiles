import AppKit
import Foundation

struct DictateError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

private let applicationSupport = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support")
private let wisprDirectory = applicationSupport.appendingPathComponent("Wispr Flow")
private let ownDirectory = applicationSupport.appendingPathComponent("Dictate")
private let wisprBundleIdentifier = "com.electron.wispr-flow"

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

/// The Flow sign-in that Dictate uses.
///
/// Dictate has no sign-in of its own. It takes the WorkOS session that the
/// Wispr Flow app saved when Juan signed in, and keeps its own copy in
/// ~/Library/Application Support/Dictate/session.json. A WorkOS refresh token
/// works once, so after Dictate refreshes the session it writes the new tokens
/// back to Wispr Flow's file when that app is not running. When it is running
/// it refreshes the session itself, and Dictate reads the newer one.
enum Account {
    private static let ownSessionFile = ownDirectory.appendingPathComponent("session.json")
    private static let wisprSessionFile = wisprDirectory.appendingPathComponent("session.json")
    private static let lock = NSLock()

    private static func session(_ json: [String: Any]?) -> [String: Any]? {
        guard let json = json,
              json["accessToken"] is String,
              json["refreshToken"] is String,
              json["userId"] is String,
              json["clientId"] is String,
              json["expiresAt"] is NSNumber else { return nil }
        return json
    }

    private static func expiry(_ session: [String: Any]) -> Double {
        (session["expiresAt"] as? NSNumber)?.doubleValue ?? 0
    }

    /// The saved session that expires last.
    private static func newestSession() -> [String: Any]? {
        let own = session(readJSON(ownSessionFile))
        let wispr = session(readJSON(wisprSessionFile)?["workosSession"] as? [String: Any])
        guard let own = own else { return wispr }
        guard let wispr = wispr else { return own }
        return expiry(wispr) >= expiry(own) ? wispr : own
    }

    static var userID: String? {
        newestSession()?["userId"] as? String
    }

    static var email: String? {
        newestSession()?["email"] as? String
    }

    /// Seconds until the access token expires. Nil when there is no session.
    static var secondsUntilExpiry: Double? {
        newestSession().map { expiry($0) - Date().timeIntervalSince1970 }
    }

    /// Returns an access token that stays valid for at least a minute, and
    /// refreshes the session first when it needs to. Blocks on the network.
    static func accessToken() throws -> String {
        lock.lock()
        defer { lock.unlock() }

        guard var session = newestSession() else {
            throw DictateError("No Flow sign-in found. Sign in to the Wispr Flow app once.")
        }
        if expiry(session) - Date().timeIntervalSince1970 > 60 {
            return session["accessToken"] as! String
        }

        let refreshed = try refresh(
            clientID: session["clientId"] as! String,
            refreshToken: session["refreshToken"] as! String)
        guard let accessToken = refreshed["access_token"] as? String,
              let expiresAt = jwtExpiry(accessToken) else {
            throw DictateError("The sign-in service returned no access token.")
        }
        session["accessToken"] = accessToken
        session["expiresAt"] = expiresAt
        if let refreshToken = refreshed["refresh_token"] as? String, !refreshToken.isEmpty {
            session["refreshToken"] = refreshToken
        }
        try writeJSON(session, to: ownSessionFile)
        writeBackToWisprFlow(session)
        return accessToken
    }

    private static func refresh(clientID: String, refreshToken: String) throws -> [String: Any] {
        var request = URLRequest(url: URL(string: "https://api.workos.com/user_management/authenticate")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "grant_type": "refresh_token",
            "client_id": clientID,
            "refresh_token": refreshToken,
        ])

        var outcome: Result<[String: Any], DictateError> = .failure(DictateError("The sign-in refresh did not finish."))
        let done = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: request) { data, response, error in
            defer { done.signal() }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if let error = error {
                outcome = .failure(DictateError("Could not refresh the Flow sign-in: \(error.localizedDescription)"))
            } else if status == 200, let data = data,
                      let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                outcome = .success(json)
            } else if status == 400 || status == 401 {
                outcome = .failure(DictateError("The Flow sign-in expired. Sign in to the Wispr Flow app again."))
            } else {
                outcome = .failure(DictateError("Could not refresh the Flow sign-in (HTTP \(status))."))
            }
        }.resume()
        done.wait()
        return try outcome.get()
    }

    private static func jwtExpiry(_ token: String) -> Double? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var payload = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
        guard let data = Data(base64Encoded: payload),
              let claims = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
        return (claims["exp"] as? NSNumber)?.doubleValue
    }

    private static func writeBackToWisprFlow(_ session: [String: Any]) {
        let running = !NSRunningApplication.runningApplications(withBundleIdentifier: wisprBundleIdentifier).isEmpty
        guard !running, var file = readJSON(wisprSessionFile),
              var theirs = file["workosSession"] as? [String: Any],
              theirs["userId"] as? String == session["userId"] as? String else { return }
        for key in ["accessToken", "refreshToken", "expiresAt"] {
            theirs[key] = session[key]
        }
        file["workosSession"] = theirs
        guard let data = try? JSONSerialization.data(withJSONObject: file) else { return }
        try? data.write(to: wisprSessionFile, options: .atomic)
    }
}

/// What the dictation service needs to know about Juan. Wispr Flow's settings
/// supply it, and ~/.config/dictate/config.json overrides them. The last
/// values read from Wispr Flow are kept in Dictate's own folder, so Dictate
/// works after Wispr Flow's data is gone.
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

    static func load() -> Profile {
        var profile = Profile()
        if let user = (readJSON(wisprDirectory.appendingPathComponent("config.json"))?["prefs"] as? [String: Any])?["user"] as? [String: Any] {
            var snapshot: [String: Any] = [:]
            for key in ["firstName", "lastName", "email", "selectedLanguages", "personalizationStyles"] {
                snapshot[key] = user[key]
            }
            snapshot["cleanup"] = (user["autoCleanup"] as? [String: Any])?["level"]
            try? writeJSON(snapshot, to: snapshotFile)
        }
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
