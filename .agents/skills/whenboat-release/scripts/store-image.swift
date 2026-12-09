// Image steps for the store screenshot scripts (store-screenshots-apple.sh,
// store-screenshots-android.sh). The scripts compile it once with swiftc.
//
//   store-image flatten <in.png> <out.png>       RGB, no alpha (App Store Connect and Play want none)
//   store-image size <in.png>                    prints WIDTHxHEIGHT
//   store-image crop <in.png> <out.png> <x> <y> <w> <h>   top-left origin, then flattened
//   store-image blank <in.png> <x> <y> <w> <h>
//       exit 0 when the region (top-left origin) is one flat colour: nothing drawn there
//       (Android's status bar without its Wi-Fi icon)
//   store-image mac-window <window.png> <out.png> light|dark
//       the Mac window centred on a plain 2880x1800 backdrop, with a shadow
//   store-image mac-menubar <dir> <out.png> "<menu-bar clock text>"
//       <dir>/window.png smaller at left, <dir>/label.png in a drawn menu bar
//       strip next to the clock text, and <dir>/popover.png under the label
//   store-image wallpaper <out.png> <w> <h>
//       a calm night-sky gradient (the Mac's dark backdrop), Android's home screen behind the widget
//   store-image mac-clock <ISO instant> <locale> <time zone>
//       the menu bar's clock text for the instant in that language (`Tue Dec 8  9:28 AM`,
//       `mar 8 dic  9:28 a. m.`, `12月8日 週二  上午9:28`): the weekday, month and day and the
//       time from the locale's own patterns, without commas, as the Mac's menu bar draws them
import AppKit
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func fail(_ s: String) -> Never {
    FileHandle.standardError.write(Data("store-image: \(s)\n".utf8))
    exit(1)
}

func load(_ p: String) -> CGImage {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil),
        let img = CGImageSourceCreateImageAtIndex(src, 0, nil)
    else { fail("can't read \(p)") }
    return img
}

let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

func context(_ w: Int, _ h: Int, alpha: Bool) -> CGContext {
    CGContext(
        data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
        bitmapInfo: (alpha ? CGImageAlphaInfo.premultipliedLast : CGImageAlphaInfo.noneSkipLast).rawValue)!
}

/// Writes `img` as an RGB PNG with no alpha channel, on white where it was transparent.
func saveFlat(_ img: CGImage, _ p: String) {
    let c = context(img.width, img.height, alpha: false)
    c.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
    c.fill(CGRect(x: 0, y: 0, width: img.width, height: img.height))
    c.draw(img, in: CGRect(x: 0, y: 0, width: img.width, height: img.height))
    guard let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: p) as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { fail("can't write \(p)") }
    CGImageDestinationAddImage(d, c.makeImage()!, nil)
    if !CGImageDestinationFinalize(d) { fail("can't write \(p)") }
}

func rgb(_ h: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((h >> 16) & 255) / 255, green: CGFloat((h >> 8) & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: a)
}

/// `img`'s shape (its alpha) filled with `color`: a template image inked.
func tinted(_ img: CGImage, _ color: CGColor) -> CGImage {
    let c = context(img.width, img.height, alpha: true)
    let r = CGRect(x: 0, y: 0, width: img.width, height: img.height)
    c.draw(img, in: r)
    c.setBlendMode(.sourceIn)
    c.setFillColor(color)
    c.fill(r)
    return c.makeImage()!
}

/// The Mac compositions (build 4's look): a soft gradient, the app's own
/// pixels pasted with a rounded clip, a shadow and a hairline.
struct Mac {
    static let W = 2880, H = 1800
    let c = context(W, H, alpha: true)
    let dark: Bool

    init(dark: Bool) {
        self.dark = dark
        let g = CGGradient(
            colorsSpace: srgb, colors: (dark ? [rgb(0x0B1A33), rgb(0x16305A)] : [rgb(0xEAF2FB), rgb(0xC9DCF2)]) as CFArray,
            locations: [0, 1])!
        c.drawLinearGradient(g, start: CGPoint(x: 0, y: CGFloat(Self.H)), end: .zero, options: [])
    }

    /// Top-left coordinates (CG's origin is bottom-left).
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect {
        CGRect(x: x, y: CGFloat(Self.H) - y - h, width: w, height: h)
    }

    func paste(_ img: CGImage, _ r: CGRect, radius: CGFloat, shadow: CGFloat = 60) {
        let path = CGPath(roundedRect: r, cornerWidth: radius, cornerHeight: radius, transform: nil)
        c.saveGState()
        c.setShadow(offset: CGSize(width: 0, height: -24), blur: shadow, color: rgb(0x0A1A33, dark ? 0.6 : 0.28))
        c.addPath(path)
        c.setFillColor(rgb(dark ? 0x0B1A33 : 0xFFFFFF))
        c.fillPath()
        c.restoreGState()
        c.saveGState()
        c.addPath(path)
        c.clip()
        c.interpolationQuality = .high
        c.draw(img, in: r)
        c.restoreGState()
        c.saveGState()
        c.addPath(path)
        c.setStrokeColor(rgb(dark ? 0xFFFFFF : 0x000000, dark ? 0.14 : 0.10))
        c.setLineWidth(2)
        c.strokePath()
        c.restoreGState()
    }

    func save(_ p: String) { saveFlat(c.makeImage()!, p) }
}

let a = CommandLine.arguments
guard a.count >= 3 else { fail("usage: see the header of store-image.swift") }
switch a[1] {
case "flatten":
    guard a.count == 4 else { fail("flatten <in> <out>") }
    saveFlat(load(a[2]), a[3])
case "size":
    let img = load(a[2])
    print("\(img.width)x\(img.height)")
case "crop":
    guard a.count == 8, let x = Int(a[4]), let y = Int(a[5]), let w = Int(a[6]), let h = Int(a[7]) else {
        fail("crop <in> <out> <x> <y> <w> <h>")
    }
    guard let part = load(a[2]).cropping(to: CGRect(x: x, y: y, width: w, height: h)) else { fail("crop outside the image") }
    saveFlat(part, a[3])
case "blank":
    guard a.count == 7, let x = Int(a[3]), let y = Int(a[4]), let w = Int(a[5]), let h = Int(a[6]) else {
        fail("blank <in> <x> <y> <w> <h>")
    }
    guard let part = load(a[2]).cropping(to: CGRect(x: x, y: y, width: w, height: h)) else { fail("blank outside the image") }
    let c = context(part.width, part.height, alpha: false)
    c.draw(part, in: CGRect(x: 0, y: 0, width: part.width, height: part.height))
    guard let data = c.data else { fail("blank: no pixels") }
    let px = data.bindMemory(to: UInt8.self, capacity: c.bytesPerRow * part.height)
    var lo = 255, hi = 0
    for row in 0..<part.height {
        for col in 0..<part.width {
            let o = row * c.bytesPerRow + col * 4
            let l = (Int(px[o]) * 299 + Int(px[o + 1]) * 587 + Int(px[o + 2]) * 114) / 1000
            lo = min(lo, l)
            hi = max(hi, l)
        }
    }
    exit(hi - lo < 24 ? 0 : 1)
case "mac-window":
    guard a.count == 5 else { fail("mac-window <window.png> <out> light|dark") }
    let m = Mac(dark: a[4] == "dark")
    let win = load(a[2])
    let w = CGFloat(win.width), h = CGFloat(win.height)
    m.paste(win, m.rect((CGFloat(Mac.W) - w) / 2, (CGFloat(Mac.H) - h) / 2, w, h), radius: 32)
    m.save(a[3])
case "mac-menubar":
    guard a.count == 5 else { fail("mac-menubar <dir> <out> <clock text>") }
    let dir = a[2]
    let m = Mac(dark: false)
    let win = load("\(dir)/window.png"), pop = load("\(dir)/popover.png"), label = load("\(dir)/label.png")
    let s: CGFloat = 0.8
    m.paste(win, m.rect(220, 344, CGFloat(win.width) * s, CGFloat(win.height) * s), radius: 28)
    let barH: CGFloat = 48
    m.c.setFillColor(rgb(0xFFFFFF, 0.72))
    m.c.fill(m.rect(0, 0, CGFloat(Mac.W), barH))
    m.c.setFillColor(rgb(0x000000, 0.08))
    m.c.fill(m.rect(0, barH - 1, CGFloat(Mac.W), 1))
    let clock = NSAttributedString(
        string: a[4],
        attributes: [.font: NSFont.systemFont(ofSize: 26, weight: .medium), .foregroundColor: NSColor(cgColor: rgb(0x1C1C1E))!])
    let line = CTLineCreateWithAttributedString(clock)
    let cw = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    let clockX = CGFloat(Mac.W) - 36 - cw
    m.c.textPosition = CGPoint(x: clockX, y: CGFloat(Mac.H) - barH + 15)
    CTLineDraw(line, m.c)
    let lw = CGFloat(label.width), lh = CGFloat(label.height)
    let labelX = clockX - 44 - lw
    // The pressed-item highlight behind the label, as when its window is open.
    m.c.addPath(CGPath(roundedRect: m.rect(labelX - 6, 4, lw + 12, barH - 8), cornerWidth: 10, cornerHeight: 10, transform: nil))
    m.c.setFillColor(rgb(0x000000, 0.10))
    m.c.fillPath()
    // The label is a template (the mark and the minutes), drawn white for the menu bar's
    // vibrancy in the headless launch (2026-12-09): ink it as a light menu bar draws it.
    m.c.draw(tinted(label, rgb(0x1C1C1E)), in: m.rect(labelX, (barH - lh) / 2, lw, lh))
    let pw = CGFloat(pop.width), ph = CGFloat(pop.height)
    let px = min(labelX + lw / 2 - pw / 2, CGFloat(Mac.W) - 24 - pw)
    m.paste(pop, m.rect(px, barH + 14, pw, ph), radius: 28, shadow: 50)
    m.save(a[3])
case "wallpaper":
    guard a.count == 5, let w = Int(a[3]), let h = Int(a[4]) else { fail("wallpaper <out> <w> <h>") }
    let c = context(w, h, alpha: false)
    let g = CGGradient(colorsSpace: srgb, colors: [rgb(0x0B1A33), rgb(0x1E3A66)] as CFArray, locations: [0, 1])!
    c.drawLinearGradient(g, start: CGPoint(x: 0, y: CGFloat(h)), end: .zero, options: [])
    saveFlat(c.makeImage()!, a[2])
case "mac-clock":
    guard a.count == 5, let zone = TimeZone(identifier: a[4]) else { fail("mac-clock <ISO instant> <locale> <time zone>") }
    let iso = ISO8601DateFormatter()
    guard let date = iso.date(from: a[2]) else { fail("not an ISO instant: \(a[2])") }
    let locale = Locale(identifier: a[3])
    func format(_ template: String) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = zone
        f.setLocalizedDateFormatFromTemplate(template)
        return f.string(from: date).replacingOccurrences(of: ",", with: "").replacingOccurrences(of: "，", with: "")
    }
    print("\(format("EEEMMMd"))  \(format("jmm"))")
default:
    fail("unknown step \(a[1])")
}
