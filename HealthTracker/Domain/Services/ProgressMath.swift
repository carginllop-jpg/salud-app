import Foundation

struct SetSample: Equatable, Sendable {
    let weightKg: Decimal
    let reps: Int
    let isRestPause: Bool

    init(weightKg: Decimal, reps: Int, isRestPause: Bool = false) {
        self.weightKg = weightKg
        self.reps = reps
        self.isRestPause = isRestPause
    }
}

enum ProgressMath {
    /// Volumen = Σ(peso × repeticiones).
    static func volume(_ sets: [SetSample]) -> Decimal {
        sets.reduce(Decimal.zero) { $0 + $1.weightKg * Decimal($1.reps) }
    }

    /// Estimación de Epley: peso × (1 + repeticiones / 30). Solo tiene sentido con al menos una repetición
    /// y en series normales: en rest-pause las repeticiones son la suma de varios bloques.
    static func estimatedOneRepMax(weightKg: Decimal, reps: Int) -> Decimal? {
        guard reps >= 1, weightKg > 0 else { return nil }
        return (weightKg * (1 + Decimal(reps) / 30)).rounded(scale: 2)
    }

    static func bestEstimatedOneRepMax(_ sets: [SetSample]) -> Decimal? {
        sets.filter { !$0.isRestPause }
            .compactMap { estimatedOneRepMax(weightKg: $0.weightKg, reps: $0.reps) }
            .max()
    }

    static func bestWeight(_ sets: [SetSample]) -> Decimal? {
        sets.filter { $0.reps >= 1 }.map(\.weightKg).max()
    }

    /// Conversión recreativa a focas. La equivalencia la define el usuario.
    static func seals(fromKilograms kilograms: Decimal, sealEquivalentKg: Decimal) -> Decimal? {
        guard sealEquivalentKg > 0 else { return nil }
        return (kilograms / sealEquivalentKg).rounded(scale: 2)
    }
}
