import Foundation

enum StudioStorage {
    static func directory(in parent: URL) -> URL {
        let files = FileManager.default
        let current = parent.appendingPathComponent("THR'd Party Remote", isDirectory: true)
        let legacy = parent.appendingPathComponent("My THR Remote", isDirectory: true)
        // Never merge two existing libraries or overwrite a user's files.
        var isDirectory: ObjCBool = false
        guard !files.fileExists(atPath: current.path),
              files.fileExists(atPath: legacy.path, isDirectory: &isDirectory),
              isDirectory.boolValue else { return current }
        do {
            try files.moveItem(at: legacy, to: current)
            return current
        } catch {
            // Keep using the original library if the move is blocked. Retry next launch.
            return files.fileExists(atPath: current.path) ? current : legacy
        }
    }
}
