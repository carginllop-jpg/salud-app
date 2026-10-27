import Foundation
import SwiftData

extension SchemaV1 {
    /// Mutación local pendiente de confirmar por el servidor.
    /// Mientras `sealedAt` es nil la entrada se puede sobrescribir (coalescencia);
    /// una vez enviada queda sellada para que los reintentos repitan exactamente el mismo contenido.
    @Model
    final class SyncOutbox {
        @Attribute(.unique) var id: UUID
        var entityRaw: String
        var recordID: UUID
        var idempotencyKey: UUID
        var payload: Data
        var isTombstone: Bool
        var baseRevision: Int?
        var sealedAt: Date?
        var attemptCount: Int
        var createdAt: Date
        var updatedAt: Date

        init(entity: SyncEntity, recordID: UUID, payload: Data, isTombstone: Bool, now: Date) {
            self.id = UUID()
            self.entityRaw = entity.rawValue
            self.recordID = recordID
            self.idempotencyKey = UUID()
            self.payload = payload
            self.isTombstone = isTombstone
            self.baseRevision = nil
            self.sealedAt = nil
            self.attemptCount = 0
            self.createdAt = now
            self.updatedAt = now
        }

        var syncEntity: SyncEntity? { SyncEntity(rawValue: entityRaw) }
    }

    @Model
    final class SyncState {
        @Attribute(.unique) var id: UUID
        var cursor: Int
        var lastAttemptAt: Date?
        var lastSuccessAt: Date?
        var lastErrorCode: String?
        var consecutiveFailures: Int
        var nextRetryAt: Date?

        init(id: UUID) {
            self.id = id
            self.cursor = 0
            self.lastAttemptAt = nil
            self.lastSuccessAt = nil
            self.lastErrorCode = nil
            self.consecutiveFailures = 0
            self.nextRetryAt = nil
        }
    }

    /// Copia de diagnóstico cuando el servidor rechaza o gana un conflicto sobre cambios locales.
    @Model
    final class SyncConflict {
        @Attribute(.unique) var id: UUID
        var entityRaw: String
        var recordID: UUID
        var kindRaw: String
        var message: String?
        var localPayload: Data?
        var serverPayload: Data?
        var serverRevision: Int?
        var detectedAt: Date

        init(
            entity: String,
            recordID: UUID,
            kind: Kind,
            message: String?,
            localPayload: Data?,
            serverPayload: Data?,
            serverRevision: Int?,
            now: Date
        ) {
            self.id = UUID()
            self.entityRaw = entity
            self.recordID = recordID
            self.kindRaw = kind.rawValue
            self.message = message
            self.localPayload = localPayload
            self.serverPayload = serverPayload
            self.serverRevision = serverRevision
            self.detectedAt = now
        }

        enum Kind: String, Sendable {
            case conflict
            case rejected
        }
    }
}
