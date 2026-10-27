import Foundation

/// Backoff exponencial con jitter: `aleatorio(0.5…1) × min(máximo, base × 2^(fallos-1))`.
struct BackoffPolicy: Equatable, Sendable {
    var baseDelay: TimeInterval
    var maximumDelay: TimeInterval
    var jitterRange: ClosedRange<Double>

    static let standard = BackoffPolicy(baseDelay: 5, maximumDelay: 15 * 60, jitterRange: 0.5...1.0)

    func delay(forFailureCount failures: Int, randomUnit: Double) -> TimeInterval {
        guard failures > 0 else { return 0 }
        let exponent = Double(min(failures - 1, 30))
        let exponential = min(maximumDelay, baseDelay * pow(2, exponent))
        let clampedUnit = min(max(randomUnit, 0), 1)
        let factor = jitterRange.lowerBound + (jitterRange.upperBound - jitterRange.lowerBound) * clampedUnit
        return exponential * factor
    }
}
