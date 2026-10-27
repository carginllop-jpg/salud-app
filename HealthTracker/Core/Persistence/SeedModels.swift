import Foundation

struct TrainingSeed: Decodable, Sendable {
    struct Note: Decodable, Sendable {
        let key: String
        let title: String
        let body: String?
        let value: String?
        let note: String?
    }

    struct Method: Decodable, Sendable {
        let key: String
        let title: String
        let steps: [String]
    }

    struct SetGroup: Decodable, Sendable {
        let count: Int
        let repsMin: Int?
        let repsMax: Int?
        let type: String?
        let targetRIR: Int?
    }

    struct Exercise: Decodable, Sendable {
        let key: String
        let movementKey: String
        let name: String
        let muscleGroup: String
        let intensityMethod: String?
        let notes: String?
        let painAlternative: String?
        let sets: [SetGroup]
    }

    struct Workout: Decodable, Sendable {
        let key: String
        let dayIndex: Int
        let name: String
        let notes: String?
        let exercises: [Exercise]
    }

    let seedVersion: Int
    let planKey: String
    let generalRules: [Note]
    let methods: [Method]
    let activity: [Note]
    let weeklySchedule: [Note]
    let workouts: [Workout]
}

struct DietSeed: Decodable, Sendable {
    struct Food: Decodable, Sendable {
        let food: String
        let grams: Decimal?
        let quantityText: String?
        let condition: String?
        let note: String?
        let gramsPerTablespoon: Decimal?
        let gramsPerTeaspoon: Decimal?
    }

    struct Category: Decodable, Sendable {
        let key: String
        let kind: String
        let alternatives: [[Food]]
    }

    struct Meal: Decodable, Sendable {
        let key: String
        let mealType: String
        let name: String
        let sourceLabel: String
        let categories: [Category]
    }

    struct Note: Decodable, Sendable {
        let key: String
        let section: String
        let title: String
        let value: String?
        let body: String?
        let grams: Decimal?
        let gramsPerTablespoon: Decimal?
        let gramsPerTeaspoon: Decimal?
    }

    let seedVersion: Int
    let planKey: String
    let disclaimer: String
    let meals: [Meal]
    let notes: [Note]
}

enum SeedLoadingError: Error, Equatable {
    case missingResource(String)
    case invalidValue(String)
}

enum SeedLoader {
    static func loadTraining(bundle: Bundle = .main) throws -> TrainingSeed {
        try JSONDecoder().decode(TrainingSeed.self, from: data(named: "training", bundle: bundle))
    }

    static func loadDiet(bundle: Bundle = .main) throws -> DietSeed {
        try JSONDecoder().decode(DietSeed.self, from: data(named: "diet", bundle: bundle))
    }

    private static func data(named name: String, bundle: Bundle) throws -> Data {
        let url = bundle.url(forResource: name, withExtension: "json")
            ?? bundle.url(forResource: name, withExtension: "json", subdirectory: "Seed")
        guard let url else { throw SeedLoadingError.missingResource("\(name).json") }
        return try Data(contentsOf: url)
    }
}

/// Perfiles fijos de la app. Comparten plantillas hasta que existan planes propios.
enum ProfileCatalog {
    struct Entry: Sendable {
        let key: String
        let name: String
        let emoji: String
        let sortOrder: Int
    }

    static let entries: [Entry] = [
        Entry(key: "cristian", name: "CRISTIAN", emoji: "🐀", sortOrder: 0),
        Entry(key: "carlos", name: "CARLOS", emoji: "🦭", sortOrder: 1),
    ]
}
