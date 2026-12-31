// Finder background for the drag and drop installer, with a matching Retina variant.
import AppKit

func render(folder: URL, scale: Int) throws {
    let width = 620, height = 354
    let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width * scale, pixelsHigh: height * scale,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let ctx = NSGraphicsContext(bitmapImageRep: image)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ctx
    ctx.cgContext.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    let ink = NSColor(srgbRed: 0.13, green: 0.14, blue: 0.23, alpha: 1)
    let secondary = NSColor(srgbRed: 0.32, green: 0.34, blue: 0.44, alpha: 1)
    let purple = NSColor(srgbRed: 0.39, green: 0.27, blue: 0.86, alpha: 1)
    let bg = NSColor(srgbRed: 0.968, green: 0.967, blue: 0.992, alpha: 1)
    bg.setFill()
    NSRect(x: 0, y: 0, width: width, height: height).fill()
    func center(_ text: String, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor, top: CGFloat) {
        let style: [NSAttributedString.Key:Any] = [.font: NSFont.systemFont(ofSize: size, weight: weight),
                .foregroundColor: color]
        let extent = text.size(withAttributes: style)
        text.draw(at: CGPoint(x: (CGFloat(width)-extent.width)/2, y: CGFloat(height)-top-extent.height), withAttributes: style)
    }
    center("Install Cellfolio", 27, .bold, ink, top: 28)
    center("Drag Cellfolio into Applications", 16, .medium, secondary, top: 72)
    let arrow = NSBezierPath()
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    arrow.lineWidth = 4
    purple.setStroke()
    arrow.move(to: NSPoint(x: 277, y: 174))
    arrow.line(to: NSPoint(x: 343, y: 174))
    arrow.move(to: NSPoint(x: 329, y: 188))
    arrow.line(to: NSPoint(x: 343, y: 174))
    arrow.line(to: NSPoint(x: 329, y: 160))
    arrow.stroke()
    center("Once copied, eject this disk and open Cellfolio from Applications.", 13, .regular, secondary, top: 303)
    NSGraphicsContext.restoreGraphicsState()
    let filename = scale == 1 ? "install.png" : "install@2x.png"
    try image.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(filename))
}
for factor in [1,2] {
    try render(folder: URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true), scale: factor)
}
