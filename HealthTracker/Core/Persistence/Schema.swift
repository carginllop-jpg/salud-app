import Foundation
import SwiftData

/// Versión 1 del esquema. Los modelos viven anidados en el `VersionedSchema` para que una futura
/// `SchemaV2` pueda declarar sus propios tipos y una `MigrationStage` entre ambas sin renombrar nada.
enum SchemaV1: VersionedSchema {
    static var versionIdentifier: Schema.Version { Schema.Version(1, 0, 0) }

    static var models: [any PersistentModel.Type] {
        [
            UserProfile.self,
            AppSettings.self,
            WorkoutTemplate.self,
            ExerciseTemplate.self,
            SetTarget.self,
            WorkoutSession.self,
            ExerciseLog.self,
            SetLog.self,
            DietMealTemplate.self,
            FoodCategory.self,
            FoodOption.self,
            PlanNote.self,
            BodyMetric.self,
            SyncOutbox.self,
            SyncState.self,
            SyncConflict.self,
        ]
    }
}

/// Estrategia de migración: cada cambio de esquema añade `SchemaVn` y una etapa aquí.
/// Las etapas ligeras cubren campos nuevos opcionales o con valor por defecto; las personalizadas
/// deben copiar datos sin borrar registros de usuario.
enum HealthTrackerMigrationPlan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SchemaV1.self] }
    static var stages: [MigrationStage] { [] }
}

typealias UserProfile = SchemaV1.UserProfile
typealias AppSettings = SchemaV1.AppSettings
typealias WorkoutTemplate = SchemaV1.WorkoutTemplate
typealias ExerciseTemplate = SchemaV1.ExerciseTemplate
typealias SetTarget = SchemaV1.SetTarget
typealias WorkoutSession = SchemaV1.WorkoutSession
typealias ExerciseLog = SchemaV1.ExerciseLog
typealias SetLog = SchemaV1.SetLog
typealias DietMealTemplate = SchemaV1.DietMealTemplate
typealias FoodCategory = SchemaV1.FoodCategory
typealias FoodOption = SchemaV1.FoodOption
typealias PlanNote = SchemaV1.PlanNote
typealias BodyMetric = SchemaV1.BodyMetric
typealias SyncOutbox = SchemaV1.SyncOutbox
typealias SyncState = SchemaV1.SyncState
typealias SyncConflict = SchemaV1.SyncConflict

enum PersistenceStore {
    enum Location: Sendable {
        case standard
        case named(String)
        case inMemory
        case file(URL)
    }

    static func makeContainer(location: Location, resetBeforeOpening: Bool = false) throws -> ModelContainer {
        let schema = Schema(versionedSchema: SchemaV1.self)
        let configuration: ModelConfiguration
        switch location {
        case .standard:
            configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false, cloudKitDatabase: .none)
        case let .named(name):
            configuration = ModelConfiguration(name, schema: schema, isStoredInMemoryOnly: false, cloudKitDatabase: .none)
        case .inMemory:
            configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        case let .file(url):
            configuration = ModelConfiguration(schema: schema, url: url, cloudKitDatabase: .none)
        }
        if resetBeforeOpening, location.isOnDisk {
            removeStoreFiles(at: configuration.url)
        }
        return try ModelContainer(
            for: schema,
            migrationPlan: HealthTrackerMigrationPlan.self,
            configurations: [configuration]
        )
    }

    static func removeStoreFiles(at url: URL) {
        let fileManager = FileManager.default
        for suffix in ["", "-shm", "-wal"] {
            let candidate = URL(fileURLWithPath: url.path + suffix)
            if fileManager.fileExists(atPath: candidate.path) {
                try? fileManager.removeItem(at: candidate)
            }
        }
    }
}

private extension PersistenceStore.Location {
    var isOnDisk: Bool {
        switch self {
        case .inMemory: false
        case .standard, .named, .file: true
        }
    }
}
