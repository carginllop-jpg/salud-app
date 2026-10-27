import Foundation

extension Decimal {
    var doubleValue: Double { NSDecimalNumber(decimal: self).doubleValue }

    func rounded(scale: Int, mode: NSDecimalNumber.RoundingMode = .plain) -> Decimal {
        var input = self
        var output = Decimal()
        NSDecimalRound(&output, &input, scale, mode)
        return output
    }
}

/// Conversión entre texto introducido por el usuario y `Decimal`, aceptando coma o punto.
enum DecimalInput {
    private static let posix = Locale(identifier: "en_US_POSIX")

    /// Devuelve `nil` si el texto no es un número con como máximo `maxFractionDigits` decimales.
    /// Un separador final ("82,") se acepta porque es un estado intermedio al escribir.
    static func parse(_ text: String, maxFractionDigits: Int = 2) -> Decimal? {
        var normalized = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: ",", with: ".")
        guard !normalized.isEmpty else { return nil }
        let parts = normalized.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count <= 2,
              let integerPart = parts.first,
              !integerPart.isEmpty,
              integerPart.count <= 4,
              integerPart.allSatisfy(\.isASCIIDigit)
        else { return nil }
        if parts.count == 2 {
            let fraction = parts[1]
            guard fraction.count <= maxFractionDigits, fraction.allSatisfy(\.isASCIIDigit) else { return nil }
            if fraction.isEmpty { normalized = String(integerPart) }
        }
        return Decimal(string: normalized, locale: posix)
    }

    static func parseInteger(_ text: String) -> Int? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 4, trimmed.allSatisfy(\.isASCIIDigit) else { return nil }
        return Int(trimmed)
    }
}

/// Formato para la red: siempre punto decimal y como máximo tres decimales.
enum WireDecimal {
    private static let posix = Locale(identifier: "en_US_POSIX")

    static func string(_ value: Decimal) -> String {
        NSDecimalNumber(decimal: value.rounded(scale: 3)).description(withLocale: posix)
    }

    static func decimal(_ string: String) -> Decimal? {
        Decimal(string: string, locale: posix)
    }
}

/// Formato visible respetando la configuración regional del usuario.
enum DecimalDisplay {
    static func string(_ value: Decimal, maxFractionDigits: Int = 2, minFractionDigits: Int = 0) -> String {
        value.formatted(.number.precision(.fractionLength(minFractionDigits...maxFractionDigits)))
    }

    /// Texto editable: sin separador de miles para que el parser lo acepte de vuelta.
    static func editable(_ value: Decimal, maxFractionDigits: Int = 2) -> String {
        value.formatted(.number.precision(.fractionLength(0...maxFractionDigits)).grouping(.never))
    }
}

private extension Character {
    var isASCIIDigit: Bool { isASCII && isNumber }
}
