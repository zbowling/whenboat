import AppKit
@testable import WhenBoatKit

/// Draws one view of the 3D Bay with the apps' renderer, to check a model by eye.
/// How to run it: docs/guides/building-models.md.
@main struct Main {
    @MainActor static func main() async {
        var given: [String: String] = [:]
        var words = Array(CommandLine.arguments.dropFirst())
        while words.count > 1, words[0].hasPrefix("--") {
            given[String(words[0].dropFirst(2))] = words[1]
            words.removeFirst(2)
        }
        guard words.count == 1, let at = given["at"]?.split(separator: ",").compactMap({ Double($0) }), at.count == 2 else {
            fail("preview --at x,y [--look degrees] [--tilt degrees] [--far mm] [--up mm] [--time ISO8601] [--light dawn|day|dusk|night] [--size w,h] [--models folder] [--photo file] out.png")
        }
        func number(_ name: String, _ otherwise: Double) -> Double { given[name].flatMap(Double.init) ?? otherwise }
        guard let time = ISO8601DateFormatter().date(from: given["time"] ?? "2026-12-07T20:00:00Z") else { fail("--time needs a form like 2026-12-07T20:00:00Z") }
        guard let light = MapLight(rawValue: given["light"] ?? "hour") else { fail("--light is hour, dawn, day, dusk or night") }
        let size = (given["size"] ?? "1000,1000").split(separator: ",").compactMap { Int($0) }
        guard size.count == 2 else { fail("--size needs a width and a height") }

        // The renderer reads the ripples from beside the program.
        let folder = URL(fileURLWithPath: given["models"] ?? "../../../../../apple/WhenBoat/Resources/Bay")
        if let resources = Bundle.main.resourceURL?.appendingPathComponent("Bay") {
            try? FileManager.default.createDirectory(at: resources, withIntermediateDirectories: true)
            try? FileManager.default.copyItem(at: folder.appendingPathComponent("waves.bin"), to: resources.appendingPathComponent("waves.bin"))
        }
        let saved = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        guard let models = BayStore(bundle: folder, saved: saved).loadBundled(), let renderer = await BayRenderer.load(models) else {
            fail("no models in \(folder.path), or Filament is missing: run make filament")
        }

        let look = number("look", 0) * .pi / 180, tilt = number("tilt", 20) * .pi / 180, far = number("far", 40) / 1000
        let back = BayPoint(-sin(look) * cos(tilt), sin(tilt), cos(look) * cos(tilt))
        let target = BayPoint(at[0] / 1000, number("up", 6) / 1000, -at[1] / 1000)
        // The renderer always draws one boat; this one is too small to see.
        let boat = BayScene.Instance(model: models.fleet.keys.sorted()[0], position: BayPoint(-0.09, 0.0015, 0.29), scale: 0.0001, turn: 0)
        let shot = BayShot(
            boat: boat, eye: target + back * far, right: BayPoint(cos(look), 0, sin(look)),
            up: BayPoint(sin(look) * sin(tilt), cos(tilt), -cos(look) * sin(tilt)), back: back, distance: far)
        guard let picture = renderer.picture(shot, width: size[0], height: size[1], at: time, picked: light) else { fail("nothing was drawn") }
        let photo = given["photo"].map { path -> CGImage in
            guard let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("can't read \(path)") }
            return image
        }
        guard let png = NSBitmapImageRep(cgImage: beside(picture, photo)).representation(using: .png, properties: [:]) else { fail("no picture") }
        do { try png.write(to: URL(fileURLWithPath: words[0])) } catch { fail("can't write \(words[0])") }
    }

    /// The photo on the left at the drawing's height, and the drawing.
    static func beside(_ picture: CGImage, _ photo: CGImage?) -> CGImage {
        guard let photo else { return picture }
        let wide = photo.width * picture.height / photo.height
        let context = CGContext(
            data: nil, width: wide + picture.width, height: picture.height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        context?.interpolationQuality = .high
        context?.draw(photo, in: CGRect(x: 0, y: 0, width: wide, height: picture.height))
        context?.draw(picture, in: CGRect(x: wide, y: 0, width: picture.width, height: picture.height))
        return context?.makeImage() ?? picture
    }

    static func fail(_ message: String) -> Never {
        FileHandle.standardError.write(Data((message + "\n").utf8))
        exit(1)
    }
}
