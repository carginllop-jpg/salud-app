import Foundation

/// Presentación de pesos respetando la unidad elegida; el almacenamiento siempre es en kg.
struct WeightFormatter: Equatable, Sendable {
    let unit: WeightUnit

    func string(kilograms: Decimal, maxFractionDigits: Int = 2) -> String {
        DecimalDisplay.string(unit.fromKilograms(kilograms).rounded(scale: maxFractionDigits), maxFractionDigits: maxFractionDigits)
    }

    func stringWithUnit(kilograms: Decimal, maxFractionDigits: Int = 2) -> String {
        "\(string(kilograms: kilograms, maxFractionDigits: maxFractionDigits)) \(unit.symbol)"
    }

    func editable(kilograms: Decimal) -> String {
        DecimalDisplay.editable(unit.fromKilograms(kilograms).rounded(scale: 2))
    }

    /// Convierte el texto del usuario (en la unidad elegida) a kg. `nil` si no es un número válido.
    func kilograms(from text: String) -> Decimal? {
        DecimalInput.parse(text).map(unit.toKilograms)
    }
}

enum SealFormatter {
    static func string(kilograms: Decimal, sealEquivalentKg: Decimal) -> String? {
        guard let seals = ProgressMath.seals(fromKilograms: kilograms, sealEquivalentKg: sealEquivalentKg) else { return nil }
        let value = DecimalDisplay.string(seals, maxFractionDigits: 2, minFractionDigits: 2)
        return String(localized: "≈ \(value) focas")
    }
}

enum TargetFormatter {
    /// "1×7–9 · 2×10–12 · 1 rest-pause", agrupando series consecutivas iguales.
    static func summary(_ targets: [SetTarget]) -> String {
        var groups: [(count: Int, label: String)] = []
        for target in targets.sorted(by: { $0.setNumber < $1.setNumber }) {
            let label = repsLabel(target)
            if let last = groups.last, last.label == label {
                groups[groups.count - 1].count += 1
            } else {
                groups.append((1, label))
            }
        }
        return groups.map { group in
            group.label == restPauseLabel ? "\(group.count) \(group.label)" : "\(group.count)×\(group.label)"
        }
        .joined(separator: " · ")
    }

    static func repsLabel(_ target: SetTarget) -> String {
        if target.setType == .restPause { return restPauseLabel }
        switch (target.repsMin, target.repsMax) {
        case let (min?, max?) where min != max: return "\(min)–\(max)"
        case let (min?, _): return "\(min)"
        case let (nil, max?): return "\(max)"
        default: return "—"
        }
    }

    private static var restPauseLabel: String { String(localized: "rest-pause") }
}
