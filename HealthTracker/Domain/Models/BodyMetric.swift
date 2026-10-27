import Foundation
import SwiftData

extension SchemaV1 {
    @Model
    final class BodyMetric {
        @Attribute(.unique) var id: UUID
        var profileID: UUID
        /// Día local `yyyy-MM-dd`: una métrica por perfil y día.
        var day: String
        var measuredAt: Date
        var weightKg: Decimal
        var bodyFatPercent: Decimal?
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var serverRevision: Int?

        convenience init(profileID: UUID, day: String, measuredAt: Date, weightKg: Decimal, bodyFatPercent: Decimal?, now: Date) {
            self.init(
                id: StableID.bodyMetric(profileID: profileID, day: day),
                profileID: profileID,
                day: day,
                measuredAt: measuredAt,
                weightKg: weightKg,
                bodyFatPercent: bodyFatPercent,
                now: now
            )
        }

        init(
            id: UUID,
            profileID: UUID,
            day: String,
            measuredAt: Date,
            weightKg: Decimal,
            bodyFatPercent: Decimal?,
            now: Date
        ) {
            self.id = id
            self.profileID = profileID
            self.day = day
            self.measuredAt = measuredAt
            self.weightKg = weightKg
            self.bodyFatPercent = bodyFatPercent
            self.createdAt = now
            self.updatedAt = now
            self.deletedAt = nil
            self.serverRevision = nil
        }
    }
}
