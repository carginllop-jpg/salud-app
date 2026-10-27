import Foundation

enum MuscleGroup: String, CaseIterable, Identifiable, Sendable {
    case pecho, espalda, hombro, biceps, triceps, cuadriceps, femoral, aductores, gemelos

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .pecho: String(localized: "Pecho")
        case .espalda: String(localized: "Espalda")
        case .hombro: String(localized: "Hombro")
        case .biceps: String(localized: "Bíceps")
        case .triceps: String(localized: "Tríceps")
        case .cuadriceps: String(localized: "Cuádriceps")
        case .femoral: String(localized: "Femoral")
        case .aductores: String(localized: "Aductores")
        case .gemelos: String(localized: "Gemelos")
        }
    }
}

enum IntensityMethod: String, Sendable {
    case restPause
    case partialsAtFailure
    case stretchPartialsAtFailure
    case failure

    var label: String {
        switch self {
        case .restPause: String(localized: "REST-PAUSE")
        case .partialsAtFailure: String(localized: "PARCIALES AL FALLO")
        case .stretchPartialsAtFailure: String(localized: "PARCIALES EN ESTIRAMIENTO")
        case .failure: String(localized: "RIR 0")
        }
    }
}

enum SetType: String, Sendable {
    case straight
    case restPause
}

enum SessionStatus: String, Sendable {
    case inProgress
    case completed
}

enum MealType: String, CaseIterable, Identifiable, Sendable {
    case desayuno, comida, merienda, cena

    var id: String { rawValue }
}

enum FoodCategoryKind: String, Sendable {
    case fruitVegetable
    case protein
    case carbohydrate
    case fat

    var displayName: String {
        switch self {
        case .fruitVegetable: String(localized: "Fruta / verdura")
        case .protein: String(localized: "Proteína")
        case .carbohydrate: String(localized: "Hidratos")
        case .fat: String(localized: "Grasa")
        }
    }
}

enum PlanNoteSection: String, Sendable {
    case trainingRule
    case trainingMethod
    case activity
    case weeklySchedule
    case disclaimer
    case hydration
    case dessert
    case supplementInfo
    case supplement
    case guideline
    case note
}

enum WeightUnit: String, CaseIterable, Identifiable, Sendable {
    case kg
    case lb

    static let kilogramsPerPound: Decimal = Decimal(string: "0.45359237")!

    var id: String { rawValue }

    var symbol: String { rawValue }

    func fromKilograms(_ kilograms: Decimal) -> Decimal {
        switch self {
        case .kg: kilograms
        case .lb: kilograms / Self.kilogramsPerPound
        }
    }

    func toKilograms(_ value: Decimal) -> Decimal {
        switch self {
        case .kg: value
        case .lb: (value * Self.kilogramsPerPound).rounded(scale: 3)
        }
    }
}

/// Entidades replicadas con el servidor. Las plantillas viajan versionadas dentro de la app.
enum SyncEntity: String, CaseIterable, Sendable {
    case workoutSession
    case exerciseLog
    case setLog
    case bodyMetric
    case preferences
}
