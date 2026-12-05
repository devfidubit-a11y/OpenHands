import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct DiffError: Error {
    let message: String
    init(_ message: String) { self.message = message }
}

let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
let bitmapInfo = CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
let maxPixels = 20_000_000
let maxBytes = 24 * 1024 * 1024

func loadPNG(_ path: String) throws -> CGImage {
    let url = URL(fileURLWithPath: path)
    let info = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
    guard info.isRegularFile == true, let size = info.fileSize, size <= maxBytes,
          let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          CGImageSourceGetType(source) as String? == UTType.png.identifier,
          let metadata = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = metadata[kCGImagePropertyPixelWidth] as? Int,
          let height = metadata[kCGImagePropertyPixelHeight] as? Int,
          width > 0, height > 0, width <= maxPixels / height,
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw DiffError("PNG inválido o mayor de 24 MiB o 20 megapíxeles")
    }
    return image
}

func pixels(_ image: CGImage) throws -> [UInt8] {
    let rowBytes = image.width * 4
    var bytes = [UInt8](repeating: 0, count: rowBytes * image.height)
    try bytes.withUnsafeMutableBytes { buffer in
        guard let context = CGContext(
            data: buffer.baseAddress, width: image.width, height: image.height,
            bitsPerComponent: 8, bytesPerRow: rowBytes, space: colorSpace, bitmapInfo: bitmapInfo
        ) else { throw DiffError("no se pudo convertir el PNG a sRGB") }
        context.setBlendMode(.copy)
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    return bytes
}

func saveHeatmap(_ bytes: [UInt8], width: Int, height: Int, path: String) throws {
    let url = URL(fileURLWithPath: path)
    guard let provider = CGDataProvider(data: Data(bytes) as CFData),
          let image = CGImage(
              width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
              bytesPerRow: width * 4, space: colorSpace,
              bitmapInfo: CGBitmapInfo(rawValue: bitmapInfo), provider: provider,
              decode: nil, shouldInterpolate: false, intent: .defaultIntent
          ),
          let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { throw DiffError("no se pudo crear el PNG de diferencias") }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw DiffError("no se pudo guardar el PNG de diferencias")
    }
}

func compare(reference: CGImage, actual: CGImage, threshold: Int, output: String) throws {
    let width = actual.width
    let height = actual.height
    guard reference.width == width, reference.height == height else {
        throw DiffError("dimensiones distintas: referencia \(reference.width)×\(reference.height), actual \(width)×\(height). Alinea las capturas a la misma escala.")
    }

    let baseline = try pixels(reference)
    let candidate = try pixels(actual)
    var heatmap = candidate
    var changed = 0
    var left = width
    var top = height
    var right = -1
    var bottom = -1
    for y in 0..<height {
        for x in 0..<width {
            let offset = (y * width + x) * 4
            let red = abs(Int(baseline[offset]) - Int(candidate[offset]))
            let green = abs(Int(baseline[offset + 1]) - Int(candidate[offset + 1]))
            let blue = abs(Int(baseline[offset + 2]) - Int(candidate[offset + 2]))
            let alpha = abs(Int(baseline[offset + 3]) - Int(candidate[offset + 3]))
            if max(red, green, blue, alpha) > threshold {
                changed += 1
                left = min(left, x)
                top = min(top, y)
                right = max(right, x)
                bottom = max(bottom, y)
                heatmap[offset] = 235
                heatmap[offset + 1] = 35
                heatmap[offset + 2] = 104
            } else {
                let muted = UInt8(185 + (Int(candidate[offset]) + Int(candidate[offset + 1]) + Int(candidate[offset + 2])) / 12)
                heatmap[offset] = muted
                heatmap[offset + 1] = muted
                heatmap[offset + 2] = muted
            }
            heatmap[offset + 3] = 255
        }
    }
    try saveHeatmap(heatmap, width: width, height: height, path: output)
    let total = width * height
    let bounds: Any = changed == 0
        ? NSNull()
        : ["x": left, "y": top, "width": right - left + 1, "height": bottom - top + 1]
    let result: [String: Any] = [
        "width": width, "height": height, "totalPixels": total, "changedPixels": changed,
        "percentChanged": Double(changed) * 100 / Double(total), "bounds": bounds,
    ]
    let json = try JSONSerialization.data(withJSONObject: result, options: [.sortedKeys])
    print(String(decoding: json, as: UTF8.self))
}

do {
    let args = CommandLine.arguments
    guard args.count == 5, let threshold = Int(args[4]), (0...255).contains(threshold) else {
        throw DiffError("uso: mobile-pixel-diff reference.png actual.png diff.png threshold")
    }
    try compare(reference: loadPNG(args[1]), actual: loadPNG(args[2]), threshold: threshold, output: args[3])
} catch {
    let message = (error as? DiffError)?.message ?? error.localizedDescription
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}
