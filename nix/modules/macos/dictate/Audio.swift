import AVFoundation

/// Converts audio to what the dictation service takes: 16 kHz mono 16-bit PCM.
final class PCMConverter {
    private static let output = AVAudioFormat(
        commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!

    private let converter: AVAudioConverter
    private let ratio: Double

    init?(from input: AVAudioFormat) {
        guard input.sampleRate > 0, let converter = AVAudioConverter(from: input, to: Self.output) else { return nil }
        self.converter = converter
        self.ratio = Self.output.sampleRate / input.sampleRate
    }

    func convert(_ buffer: AVAudioPCMBuffer) -> Data {
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
        guard let converted = AVAudioPCMBuffer(pcmFormat: Self.output, frameCapacity: capacity) else { return Data() }
        var supplied = false
        var error: NSError?
        converter.convert(to: converted, error: &error) { _, status in
            if supplied {
                status.pointee = .noDataNow
                return nil
            }
            supplied = true
            status.pointee = .haveData
            return buffer
        }
        guard error == nil, converted.frameLength > 0, let samples = converted.int16ChannelData else { return Data() }
        return Data(bytes: samples[0], count: Int(converted.frameLength) * 2)
    }
}

/// Records the default microphone. `onAudio` runs on the main queue.
final class Recorder {
    private let engine = AVAudioEngine()

    func start(onAudio: @escaping (Data) -> Void) throws {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard let converter = PCMConverter(from: format) else {
            throw DictateError("No microphone is available.")
        }
        input.installTap(onBus: 0, bufferSize: 1600, format: format) { buffer, _ in
            let audio = converter.convert(buffer)
            if !audio.isEmpty {
                DispatchQueue.main.async { onAudio(audio) }
            }
        }
        engine.prepare()
        do {
            try engine.start()
        } catch {
            input.removeTap(onBus: 0)
            throw DictateError("Could not start the microphone: \(error.localizedDescription)")
        }
    }

    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }
}

/// Reads an audio file as chunks of 16 kHz mono 16-bit PCM.
func readAudioFile(_ path: String) throws -> [Data] {
    let file: AVAudioFile
    do {
        file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    } catch {
        throw DictateError("Could not read \(path): \(error.localizedDescription)")
    }
    let format = file.processingFormat
    guard let converter = PCMConverter(from: format),
          let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(format.sampleRate / 10)) else {
        throw DictateError("Could not convert \(path).")
    }
    var chunks: [Data] = []
    while file.framePosition < file.length {
        do {
            try file.read(into: buffer)
        } catch {
            throw DictateError("Could not read \(path): \(error.localizedDescription)")
        }
        if buffer.frameLength == 0 { break }
        chunks.append(converter.convert(buffer))
    }
    return chunks
}
