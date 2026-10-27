import Foundation
import SwiftData

/// Registra mutaciones en la outbox dentro del mismo contexto que el cambio de dominio,
/// de modo que ambos se guardan juntos o no se guarda ninguno.
enum OutboxWriter {
    static func record<Payload: Encodable>(
        entity: SyncEntity,
        recordID: UUID,
        payload: Payload,
        isTombstone: Bool,
        in context: ModelContext,
        now: Date
    ) throws {
        let data = try SyncCodec.encode(payload)
        let entityRaw = entity.rawValue
        var descriptor = FetchDescriptor<SyncOutbox>(
            predicate: #Predicate { $0.recordID == recordID && $0.entityRaw == entityRaw && $0.sealedAt == nil }
        )
        descriptor.fetchLimit = 1
        if let pending = try context.fetch(descriptor).first {
            pending.payload = data
            pending.isTombstone = isTombstone
            pending.updatedAt = now
        } else {
            context.insert(SyncOutbox(entity: entity, recordID: recordID, payload: data, isTombstone: isTombstone, now: now))
        }
    }

    static func record(_ session: WorkoutSession, in context: ModelContext, now: Date) throws {
        try record(
            entity: .workoutSession,
            recordID: session.id,
            payload: session.makePayload(),
            isTombstone: session.deletedAt != nil,
            in: context,
            now: now
        )
    }

    static func record(_ log: ExerciseLog, in context: ModelContext, now: Date) throws {
        try record(
            entity: .exerciseLog,
            recordID: log.id,
            payload: log.makePayload(),
            isTombstone: log.deletedAt != nil,
            in: context,
            now: now
        )
    }

    static func record(_ set: SetLog, in context: ModelContext, now: Date) throws {
        try record(
            entity: .setLog,
            recordID: set.id,
            payload: set.makePayload(),
            isTombstone: set.deletedAt != nil,
            in: context,
            now: now
        )
    }

    static func record(_ metric: BodyMetric, in context: ModelContext, now: Date) throws {
        try record(
            entity: .bodyMetric,
            recordID: metric.id,
            payload: metric.makePayload(),
            isTombstone: metric.deletedAt != nil,
            in: context,
            now: now
        )
    }

    static func recordPreferences(_ settings: AppSettings, in context: ModelContext, now: Date) throws {
        try record(
            entity: .preferences,
            recordID: StableID.sharedPreferences,
            payload: settings.makePreferencesPayload(),
            isTombstone: false,
            in: context,
            now: now
        )
    }
}
