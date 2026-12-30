import Foundation

/// The finer models of the city that the app doesn't come with, in files of one block of about 3 km each
/// (docs/domain/content-packs.md). One is downloaded when the map comes close to it and kept for the next time,
/// the longest unused let go. The request names the file and nothing else. `BayDetail` on Android has the same rules.
@MainActor public final class BayDetail {
    /// The wait after a download that failed.
    nonisolated private static let rest = Duration.seconds(60)

    private let folder: URL
    private let content: URL
    private let limit: Int
    private let fetch: ContentFetch
    /// Something has arrived that the last picture could have used.
    public var onArrival: (() -> Void)?

    private var held: Set<String>
    private var wanted: [PackFile] = []
    private var busy = false
    private var again: ContinuousClock.Instant?

    /// `base` is the API, `folder` where the files are kept, and `limit` how many bytes of them.
    public init(folder: URL, base: URL, limit: Int = 128 * 1024 * 1024, fetch: @escaping ContentFetch = fetchContent) {
        (self.folder, self.limit, self.fetch) = (folder, limit, fetch)
        content = base.appendingPathComponent("v1/content")
        held = Set((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [])
    }

    /// Whether a file is on the device.
    public func has(_ file: PackFile) -> Bool { held.contains(file.sha256) }

    /// The files a picture could use, the most needed first. One is downloaded at a time, so a view that moves on
    /// doesn't leave a line of them behind.
    /// Flow: docs/flows/live-boats.md#download-the-near-models-of-what-is-close
    public func want(_ files: [PackFile]) {
        wanted = files.filter { !has($0) }
        next()
    }

    /// A file couldn't be read after all: the system may have emptied the folder.
    public func lost(_ file: PackFile) {
        try? FileManager.default.removeItem(at: folder.appendingPathComponent(file.sha256))
        held.remove(file.sha256)
        again = .now + Self.rest
    }

    private func next() {
        guard !busy, let file = wanted.first, again.map({ $0 <= .now }) ?? true else { return }
        busy = true
        Task {
            let kept = await Self.download(file, from: content, to: folder, limit: limit, fetch: fetch)
            busy = false
            if let kept {
                held = kept
                onArrival?()
            } else {
                again = .now + Self.rest
            }
            wanted.removeAll(where: has)
            next()
        }
    }

    /// Keeps a file once it is what it should be. Returns the names of all that are kept then, or nil.
    nonisolated private static func download(
        _ file: PackFile, from content: URL, to folder: URL, limit: Int, fetch: ContentFetch
    ) async -> Set<String>? {
        guard let bytes = await file.fetch(from: content, fetch) else { return nil }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try bytes.write(to: folder.appendingPathComponent(file.sha256), options: .atomic)
            return try trim(folder, to: limit, keeping: file.sha256)
        } catch { return nil }
    }

    /// Lets the longest unused go until the rest fit.
    nonisolated private static func trim(_ folder: URL, to limit: Int, keeping new: String) throws -> Set<String> {
        let about: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(about)).map { url in
            let values = try url.resourceValues(forKeys: about)
            return (url: url, bytes: values.fileSize ?? 0, used: values.contentModificationDate ?? .distantPast)
        }
        var total = files.reduce(0) { $0 + $1.bytes }
        var kept = Set(files.map(\.url.lastPathComponent))
        for file in files.sorted(by: { $0.used < $1.used }) where total > limit && file.url.lastPathComponent != new {
            try FileManager.default.removeItem(at: file.url)
            kept.remove(file.url.lastPathComponent)
            total -= file.bytes
        }
        return kept
    }

    /// The bytes of a file that is kept, which counts as a use of it.
    nonisolated static func read(_ file: PackFile, in folder: URL) -> Data? {
        let url = folder.appendingPathComponent(file.sha256)
        guard let data = try? Data(contentsOf: url, options: .mappedIfSafe), data.count == file.bytes else { return nil }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        return data
    }
}
