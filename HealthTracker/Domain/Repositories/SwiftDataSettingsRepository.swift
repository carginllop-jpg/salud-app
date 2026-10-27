import Foundation
import SwiftData

@MainActor
final class SwiftDataSettingsRepository: SwiftDataRepositoryBase, SettingsRepository, ProfileRepository {
    func settings() throws -> AppSettings {
        let id = StableID.deviceSettings
        if let existing = try first(FetchDescriptor<AppSettings>(predicate: #Predicate { $0.id == id })) {
            return existing
        }
        let created = insert(AppSettings(id: id, now: clock()))
        try commit(notifySync: false)
        return created
    }

    func selectProfile(_ id: UUID?) throws {
        let settings = try self.settings()
        guard settings.selectedProfileID != id else { return }
        settings.selectedProfileID = id
        settings.updatedAt = clock()
        try commit(notifySync: false)
    }

    func updateSealEquivalent(_ kilograms: Decimal) throws {
        try Validator.sealEquivalent(kilograms)
        let settings = try self.settings()
        guard settings.sealEquivalentKg != kilograms else { return }
        let now = clock()
        settings.sealEquivalentKg = kilograms
        settings.preferencesUpdatedAt = now
        settings.updatedAt = now
        try OutboxWriter.recordPreferences(settings, in: context, now: now)
        try commit()
    }

    func updateWeightUnit(_ unit: WeightUnit) throws {
        let settings = try self.settings()
        guard settings.weightUnit != unit else { return }
        settings.weightUnit = unit
        settings.updatedAt = clock()
        try commit(notifySync: false)
    }

    func profiles() throws -> [UserProfile] {
        try context.fetch(FetchDescriptor<UserProfile>(sortBy: [SortDescriptor(\UserProfile.sortOrder)]))
    }

    func profile(id: UUID) throws -> UserProfile? {
        try first(FetchDescriptor<UserProfile>(predicate: #Predicate { $0.id == id }))
    }
}
