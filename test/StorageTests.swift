import Foundation

@main struct StorageTests {
    static func main() throws {
        let fm = FileManager.default
        let base = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let old = base.appendingPathComponent("My THR Remote", isDirectory: true)
        let new = base.appendingPathComponent("THR'd Party Remote", isDirectory: true)
        try fm.createDirectory(at: base, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: base) }
        precondition(StudioStorage.directory(in: base) == new)
        let names = ["library.json", "Memory Backups/test.thrl6p", "custom-labels.json", "logos/test.svg"]
        let data = Data("Test".utf8)
        for name in names {
            let file = old.appendingPathComponent(name)
            try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: file)
        }
        precondition(StudioStorage.directory(in: base) == new)
        precondition(!fm.fileExists(atPath: old.path))
        precondition(StudioStorage.directory(in: base) == new)
        try fm.createDirectory(at: old, withIntermediateDirectories: false)
        let other = old.appendingPathComponent("library.json")
        try Data("Other".utf8).write(to: other)
        precondition(StudioStorage.directory(in: base) == new)
        let unchanged = try Data(contentsOf: other)
        precondition(unchanged == Data("Other".utf8))
        for name in names {
            let migrated = try Data(contentsOf: new.appendingPathComponent(name))
            precondition(migrated == data)
        }
        print("PASS fresh storage, migration, repeat launch and separate libraries")
    }
}
