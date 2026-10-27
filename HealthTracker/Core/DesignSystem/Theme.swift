import SwiftUI

/// Estética industrial y minimalista: negro/blanco puro, un único acento rojo, tipografía del sistema
/// con variantes monoespaciadas para cifras y etiquetas.
enum Theme {
    static let accent = Color(red: 0.89, green: 0.11, blue: 0.13)
    static let background = Color(uiColor: .systemBackground)
    static let primaryText = Color.primary
    static let secondaryText = Color.secondary
    static let hairline = Color.primary.opacity(0.16)

    static let cornerRadius: CGFloat = 14
    static let borderWidth: CGFloat = 1
    static let minimumTapSize: CGFloat = 44

    enum Spacing {
        static let xs: CGFloat = 4
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        static let l: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
    }
}

extension Font {
    /// Etiquetas de sección en mayúsculas y monoespaciadas.
    static var label: Font { .system(.caption, design: .monospaced).weight(.semibold) }
    static var monoBody: Font { .system(.body, design: .monospaced) }
    static var monoCallout: Font { .system(.callout, design: .monospaced) }
    static var bigNumber: Font { .system(.largeTitle, design: .monospaced).weight(.semibold) }
    static var mediumNumber: Font { .system(.title2, design: .monospaced).weight(.semibold) }
    static var tileTitle: Font { .system(.title, design: .default).weight(.heavy) }
}

/// Animaciones cortas y estándar; desactivadas con Reducir movimiento.
enum Motion {
    static func standard(reduceMotion: Bool) -> Animation? {
        reduceMotion ? nil : .easeInOut(duration: 0.2)
    }
}
