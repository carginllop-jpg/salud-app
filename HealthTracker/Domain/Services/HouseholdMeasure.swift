import Foundation

/// Equivalencias domésticas aproximadas. Solo existen cuando la semilla define gramos por
/// cucharada/cucharadita para ese ingrediente; los gramos siguen siendo la unidad canónica.
enum HouseholdMeasure {
    enum Unit: Equatable, Sendable {
        case tablespoon
        case teaspoon
    }

    struct Approximation: Equatable, Sendable {
        let amount: Decimal
        let unit: Unit
    }

    static func approximate(grams: Decimal, gramsPerTablespoon: Decimal?, gramsPerTeaspoon: Decimal?) -> Approximation? {
        guard grams > 0 else { return nil }
        if let gramsPerTablespoon, gramsPerTablespoon > 0, grams / gramsPerTablespoon >= 1 || gramsPerTeaspoon == nil {
            return Approximation(amount: (grams / gramsPerTablespoon).rounded(scale: 1), unit: .tablespoon)
        }
        if let gramsPerTeaspoon, gramsPerTeaspoon > 0 {
            return Approximation(amount: (grams / gramsPerTeaspoon).rounded(scale: 1), unit: .teaspoon)
        }
        return nil
    }

    static func label(_ approximation: Approximation) -> String {
        let amount = DecimalDisplay.string(approximation.amount, maxFractionDigits: 1)
        switch approximation.unit {
        case .tablespoon: return String(localized: "≈ \(amount) cda")
        case .teaspoon: return String(localized: "≈ \(amount) cdta")
        }
    }
}
