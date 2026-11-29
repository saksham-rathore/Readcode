import AppKit
import CoreGraphics
import Foundation

struct Housing: Encodable {
    let id: UInt32
    let x: Double
    let y: Double
    let width: Double
    let depth: Double
}

var housings: [Housing] = []
let screens = NSScreen.screens
if #available(macOS 12.0, *), let desktopTop = screens.first?.frame.maxY {
    for screen in screens {
        let depth = screen.safeAreaInsets.top
        guard depth > 0,
              let left = screen.auxiliaryTopLeftArea,
              let right = screen.auxiliaryTopRightArea,
              let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        else { continue }

        let opening = right.minX - left.maxX
        guard opening > 0, opening < screen.frame.width / 2 else { continue }
        housings.append(Housing(
            id: id.uint32Value,
            x: Double(left.maxX),
            y: Double(desktopTop - screen.frame.maxY),
            width: Double(opening),
            depth: Double(depth)
        ))
    }
}

let output = try JSONEncoder().encode(housings)
FileHandle.standardOutput.write(output)
