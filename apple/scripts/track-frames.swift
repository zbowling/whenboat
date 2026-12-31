// Stills from a recording, for a look at motion that screenshots can't show.
//
//   swift track-frames.swift <movie> <out prefix> <seconds from the start>…
//   swift track-frames.swift --strip <out.png> <cropY> <cropH> <png>…
//
// The first form writes <out prefix>-<seconds>.png for each time. The second
// stacks the same horizontal band of several stills (pixels from the top), so
// a transition reads top to bottom.
// `track-motion.sh` runs it on what docs/design/track-continuum.md describes.
import AVFoundation
import AppKit

func write(_ image: CGImage, _ path: String) {
    let rep = NSBitmapImageRep(cgImage: image)
    try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
}

let args = Array(CommandLine.arguments.dropFirst())
if args.first == "--strip", args.count > 4, let y = Double(args[2]), let h = Double(args[3]) {
    let bands = args[4...].compactMap { path -> CGImage? in
        guard let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
        return image.cropping(to: CGRect(x: 0, y: y, width: Double(image.width), height: h))
    }
    guard let width = bands.map(\.width).max(),
        let ctx = CGContext(
            data: nil, width: width, height: Int(h) * bands.count, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { exit(1) }
    for (i, band) in bands.enumerated() {
        ctx.draw(band, in: CGRect(x: 0, y: Int(h) * (bands.count - 1 - i), width: band.width, height: Int(h)))
    }
    if let image = ctx.makeImage() { write(image, args[1]) }
} else if args.count > 2 {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: args[0])))
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    for seconds in args[2...].compactMap(Double.init) {
        let time = CMTime(seconds: seconds, preferredTimescale: 600)
        if let image = try? generator.copyCGImage(at: time, actualTime: nil) {
            write(image, "\(args[1])-\(String(format: "%05.2f", seconds)).png")
        }
    }
} else {
    print("usage: track-frames.swift <movie> <out prefix> <seconds>… | --strip <out.png> <cropY> <cropH> <png>…")
    exit(64)
}
