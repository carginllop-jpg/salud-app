import Foundation
import SwiftData

extension SchemaV1 {
    @Model
    final class UserProfile {
        @Attribute(.unique) var id: UUID
        var key: String
        var name: String
        var emoji: String
        var sortOrder: Int
        /// Permite asignar plantillas distintas por perfil en el futuro.
        var trainingPlanKey: String
        var dietPlanKey: String
        var createdAt: Date
        var updatedAt: Date

        init(
            id: UUID,
            key: String,
            name: String,
            emoji: String,
            sortOrder: Int,
            trainingPlanKey: String,
            dietPlanKey: String,
            now: Date
        ) {
            self.id = id
            self.key = key
            self.name = name
            self.emoji = emoji
            self.sortOrder = sortOrder
            self.trainingPlanKey = trainingPlanKey
            self.dietPlanKey = dietPlanKey
            self.createdAt = now
            self.updatedAt = now
        }

        var displayName: String { "\(name) \(emoji)" }
    }

    @Model
    final class AppSettings {
        @Attribute(.unique) var id: UUID
        /// Preferencia de este dispositivo: nunca se sincroniza.
        var selectedProfileID: UUID?
        /// Preferencia compartida entre dispositivos vinculados.
        var sealEquivalentKg: Decimal
        var weightUnitRaw: String
        var trainingSeedVersion: Int
        var dietSeedVersion: Int
        var preferencesUpdatedAt: Date
        var preferencesServerRevision: Int?
        var createdAt: Date
        var updatedAt: Date

        static let defaultSealEquivalentKg: Decimal = 100

        init(id: UUID, now: Date) {
            self.id = id
            self.selectedProfileID = nil
            self.sealEquivalentKg = Self.defaultSealEquivalentKg
            self.weightUnitRaw = WeightUnit.kg.rawValue
            self.trainingSeedVersion = 0
            self.dietSeedVersion = 0
            self.preferencesUpdatedAt = now
            self.preferencesServerRevision = nil
            self.createdAt = now
            self.updatedAt = now
        }

        var weightUnit: WeightUnit {
            get { WeightUnit(rawValue: weightUnitRaw) ?? .kg }
            set { weightUnitRaw = newValue.rawValue }
        }
    }
}
