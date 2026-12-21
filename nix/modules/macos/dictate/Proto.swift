import Foundation

// The subset of the protobuf wire format that the Flow dictation messages use.

struct ProtoWriter {
    private(set) var data = Data()

    private mutating func varint(_ value: UInt64) {
        var rest = value
        while rest >= 0x80 {
            data.append(UInt8(rest & 0x7f) | 0x80)
            rest >>= 7
        }
        data.append(UInt8(rest))
    }

    private mutating func key(_ field: Int, wireType: UInt64) {
        varint(UInt64(field) << 3 | wireType)
    }

    /// Writes an integer, enum or bool field. Zero is the default and is left out.
    mutating func int(_ field: Int, _ value: Int) {
        guard value != 0 else { return }
        key(field, wireType: 0)
        varint(UInt64(value))
    }

    mutating func bytes(_ field: Int, _ value: Data) {
        key(field, wireType: 2)
        varint(UInt64(value.count))
        data.append(value)
    }

    /// Writes a string field. The empty string is the default and is left out.
    mutating func string(_ field: Int, _ value: String) {
        guard !value.isEmpty else { return }
        bytes(field, Data(value.utf8))
    }

    mutating func message(_ field: Int, _ build: (inout ProtoWriter) -> Void) {
        var writer = ProtoWriter()
        build(&writer)
        bytes(field, writer.data)
    }

    mutating func packedInts(_ field: Int, _ values: [Int]) {
        guard !values.isEmpty else { return }
        var writer = ProtoWriter()
        for value in values { writer.varint(UInt64(value)) }
        bytes(field, writer.data)
    }
}

struct ProtoMessage {
    private enum Value {
        case varint(UInt64)
        case bytes(Data)
    }

    private var fields: [Int: Value] = [:]

    /// Returns nil when the data is not a well-formed message.
    init?(_ data: Data) {
        let input = [UInt8](data)
        var position = 0

        func varint() -> UInt64? {
            var result: UInt64 = 0
            var shift: UInt64 = 0
            while position < input.count, shift < 64 {
                let byte = input[position]
                position += 1
                result |= UInt64(byte & 0x7f) << shift
                if byte < 0x80 { return result }
                shift += 7
            }
            return nil
        }

        while position < input.count {
            guard let key = varint() else { return nil }
            let field = Int(key >> 3)
            switch key & 7 {
            case 0:
                guard let value = varint() else { return nil }
                fields[field] = .varint(value)
            case 1:
                guard position + 8 <= input.count else { return nil }
                position += 8
            case 2:
                guard let length = varint(), length <= UInt64(input.count - position) else { return nil }
                fields[field] = .bytes(Data(input[position..<position + Int(length)]))
                position += Int(length)
            case 5:
                guard position + 4 <= input.count else { return nil }
                position += 4
            default:
                return nil
            }
        }
    }

    func has(_ field: Int) -> Bool {
        fields[field] != nil
    }

    func int(_ field: Int) -> Int {
        if case .varint(let value)? = fields[field] { return Int(truncatingIfNeeded: value) }
        return 0
    }

    func string(_ field: Int) -> String {
        if case .bytes(let value)? = fields[field] { return String(decoding: value, as: UTF8.self) }
        return ""
    }

    func message(_ field: Int) -> ProtoMessage? {
        if case .bytes(let value)? = fields[field] { return ProtoMessage(value) }
        return nil
    }
}
