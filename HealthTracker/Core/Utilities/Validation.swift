import Foundation

enum ValidationRange {
    static let liftedWeightKg: ClosedRange<Decimal> = 0...1000
    static let reps: ClosedRange<Int> = 0...100
    static let rir: ClosedRange<Int> = 0...10
    static let bodyWeightKg: ClosedRange<Decimal> = 20...400
    static let bodyFatPercent: ClosedRange<Decimal> = 1...75
    static let sealEquivalentKg: ClosedRange<Decimal> = 1...5000
}

enum ValidationError: Error, Equatable, LocalizedError {
    case invalidNumber
    case liftedWeightOutOfRange
    case repsOutOfRange
    case rirOutOfRange
    case bodyWeightOutOfRange
    case bodyFatOutOfRange
    case sealEquivalentOutOfRange
    case noCompletedSets
    case incompleteCompletedSet(exercise: String, setNumber: Int)

    var errorDescription: String? {
        switch self {
        case .invalidNumber:
            String(localized: "Número no válido.")
        case .liftedWeightOutOfRange:
            String(localized: "El peso debe estar entre 0 y 1000 kg.")
        case .repsOutOfRange:
            String(localized: "Las repeticiones deben estar entre 0 y 100.")
        case .rirOutOfRange:
            String(localized: "El RIR debe estar entre 0 y 10.")
        case .bodyWeightOutOfRange:
            String(localized: "El peso corporal debe estar entre 20 y 400 kg.")
        case .bodyFatOutOfRange:
            String(localized: "La grasa corporal debe estar entre 1 y 75 %.")
        case .sealEquivalentOutOfRange:
            String(localized: "La equivalencia debe estar entre 1 y 5000 kg.")
        case .noCompletedSets:
            String(localized: "Marca al menos una serie como completada.")
        case let .incompleteCompletedSet(exercise, setNumber):
            String(localized: "\(exercise): la serie \(setNumber) está completada pero le falta peso o repeticiones.")
        }
    }
}

enum Validator {
    static func liftedWeight(_ value: Decimal?) throws {
        guard let value else { return }
        guard ValidationRange.liftedWeightKg.contains(value) else { throw ValidationError.liftedWeightOutOfRange }
    }

    static func reps(_ value: Int?) throws {
        guard let value else { return }
        guard ValidationRange.reps.contains(value) else { throw ValidationError.repsOutOfRange }
    }

    static func rir(_ value: Int?) throws {
        guard let value else { return }
        guard ValidationRange.rir.contains(value) else { throw ValidationError.rirOutOfRange }
    }

    static func bodyWeight(_ value: Decimal) throws {
        guard ValidationRange.bodyWeightKg.contains(value) else { throw ValidationError.bodyWeightOutOfRange }
    }

    static func bodyFat(_ value: Decimal?) throws {
        guard let value else { return }
        guard ValidationRange.bodyFatPercent.contains(value) else { throw ValidationError.bodyFatOutOfRange }
    }

    static func sealEquivalent(_ value: Decimal) throws {
        guard ValidationRange.sealEquivalentKg.contains(value) else { throw ValidationError.sealEquivalentOutOfRange }
    }
}
