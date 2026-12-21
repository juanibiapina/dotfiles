import AppKit

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("dictate: \(message)\n".utf8))
    exit(1)
}

/// Sends an audio file to the dictation service and prints the text.
func transcribeFile(_ path: String) {
    do {
        let chunks = try readAudioFile(path)
        let token = try Account.accessToken()
        guard let userID = Account.userID else { fail(Account.noSessionMessage) }
        Profile.refresh(accessToken: token)
        let stream = DictationStream(
            accessToken: token, userID: userID, profile: Profile.load(), app: TargetApp()
        ) { result in
            switch result {
            case .success(let transcript):
                print(transcript.text)
                exit(0)
            case .failure(let error):
                fail(error.description)
            }
        }
        for chunk in chunks { stream.send(audio: chunk) }
        stream.commit()
        RunLoop.main.run()
    } catch {
        fail("\(error)")
    }
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch arguments.first {
case "transcribe" where arguments.count == 2:
    transcribeFile(arguments[1])
case "status" where arguments.count == 1:
    if let seconds = Account.secondsUntilExpiry {
        print("Flow sign-in: \(Account.email ?? "unknown account"), access token valid for \(Int(seconds / 60)) more minutes")
    } else {
        print("Flow sign-in: none. Choose Sign In to Flow in the Dictate menu.")
    }
case nil:
    let delegate = AppDelegate()
    NSApplication.shared.delegate = delegate
    NSApplication.shared.setActivationPolicy(.accessory)
    NSApplication.shared.run()
default:
    fail("usage: dictate [transcribe <audio file> | status]")
}
