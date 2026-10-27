import Foundation
import SwiftData

struct PreparedMutation: Equatable, Sendable {
    let outboxID: UUID
    let request: MutationRequest
}

struct PushApplication: Equatable, Sendable {
    var applied = 0
    var conflicts = 0
    var rejected = 0
    var changedLocalData: Bool { conflicts > 0 }
}

struct SyncStatusSnapshot: Equatable, Sendable {
    let cursor: Int
    let pendingCount: Int
    let conflictCount: Int
    let lastAttemptAt: Date?
    let lastSuccessAt: Date?
    let lastErrorCode: String?
    let nextRetryAt: Date?
}

/// Acceso a SwiftData desde la sincronización. Comparte el contexto principal con la interfaz para que
/// los cambios remotos sean visibles de inmediato sin objetos obsoletos entre contextos; la red y la
/// coordinación viven fuera del hilo principal en `SyncEngine`. El volumen de datos es pequeño.
@MainActor
final class SyncStore {
    let modelContext: ModelContext

    init(modelContext: ModelContext) {
        self.modelContext = modelContext
    }

    // MARK: Estado

    func snapshot() throws -> SyncStatusSnapshot {
        let state = try loadState()
        return SyncStatusSnapshot(
            cursor: state.cursor,
            pendingCount: try modelContext.fetchCount(FetchDescriptor<SyncOutbox>()),
            conflictCount: try modelContext.fetchCount(FetchDescriptor<SyncConflict>()),
            lastAttemptAt: state.lastAttemptAt,
            lastSuccessAt: state.lastSuccessAt,
            lastErrorCode: state.lastErrorCode,
            nextRetryAt: state.nextRetryAt
        )
    }

    func cursor() throws -> Int {
        try loadState().cursor
    }

    func recordAttempt(now: Date) throws {
        let state = try loadState()
        state.lastAttemptAt = now
        try modelContext.save()
    }

    func recordSuccess(now: Date) throws {
        let state = try loadState()
        state.lastSuccessAt = now
        state.lastErrorCode = nil
        state.consecutiveFailures = 0
        state.nextRetryAt = nil
        try modelContext.save()
    }

    /// Devuelve el instante a partir del cual se permite el siguiente intento automático.
    func recordFailure(
        code: String,
        now: Date,
        policy: BackoffPolicy,
        randomUnit: Double,
        minimumDelay: TimeInterval?
    ) throws -> Date {
        let state = try loadState()
        state.consecutiveFailures += 1
        state.lastErrorCode = code
        var delay = policy.delay(forFailureCount: state.consecutiveFailures, randomUnit: randomUnit)
        if let minimumDelay {
            delay = max(delay, minimumDelay)
        }
        let next = now.addingTimeInterval(delay)
        state.nextRetryAt = next
        try modelContext.save()
        return next
    }

    // MARK: Push

    /// Selecciona como mucho una entrada por registro, la más antigua. Las entradas nuevas se sellan
    /// con la revisión conocida del servidor; las ya selladas se reenvían idénticas (misma clave).
    func prepareBatch(limit: Int, now: Date) throws -> [PreparedMutation] {
        let descriptor = FetchDescriptor<SyncOutbox>(sortBy: [SortDescriptor(\SyncOutbox.createdAt)])
        let entries = try modelContext.fetch(descriptor)
        var seen = Set<UUID>()
        var batch: [PreparedMutation] = []
        for entry in entries where batch.count < limit {
            guard seen.insert(entry.recordID).inserted else { continue }
            guard let entity = entry.syncEntity else {
                modelContext.delete(entry)
                continue
            }
            if entry.sealedAt == nil {
                entry.baseRevision = try serverRevision(entity: entity, id: entry.recordID)
                entry.sealedAt = now
            }
            entry.attemptCount += 1
            let request = MutationRequest(
                idempotencyKey: entry.idempotencyKey,
                entity: entity.rawValue,
                id: entry.recordID,
                baseRevision: entry.baseRevision,
                deleted: entry.isTombstone,
                payload: try JSONValue(data: entry.payload)
            )
            batch.append(PreparedMutation(outboxID: entry.id, request: request))
        }
        try modelContext.save()
        return batch
    }

    func applyPushResults(_ results: [PushResult], prepared: [PreparedMutation], now: Date) throws -> PushApplication {
        var outcome = PushApplication()
        let preparedByKey = Dictionary(uniqueKeysWithValues: prepared.map { ($0.request.idempotencyKey, $0) })
        for result in results {
            guard let item = preparedByKey[result.idempotencyKey],
                  let entry = try outboxEntry(id: item.outboxID),
                  let entity = SyncEntity(rawValue: item.request.entity)
            else { continue }
            let recordID = item.request.id

            switch result.status {
            case .applied:
                if let revision = result.revision {
                    try raiseServerRevision(entity: entity, id: recordID, to: revision)
                }
                modelContext.delete(entry)
                outcome.applied += 1

            case .conflict:
                guard let server = result.server else { continue }
                modelContext.insert(SyncConflict(
                    entity: entity.rawValue,
                    recordID: recordID,
                    kind: .conflict,
                    message: nil,
                    localPayload: try currentPayload(entity: entity, id: recordID),
                    serverPayload: try server.payload.data(),
                    serverRevision: server.revision,
                    now: now
                ))
                try applyRemote(
                    entity: entity,
                    id: recordID,
                    revision: server.revision,
                    deleted: server.deleted,
                    payload: server.payload,
                    now: now
                )
                try deleteOutboxEntries(recordID: recordID)
                outcome.conflicts += 1

            case .rejected:
                modelContext.insert(SyncConflict(
                    entity: entity.rawValue,
                    recordID: recordID,
                    kind: .rejected,
                    message: result.error?.code,
                    localPayload: entry.payload,
                    serverPayload: nil,
                    serverRevision: nil,
                    now: now
                ))
                modelContext.delete(entry)
                outcome.rejected += 1
            }
        }
        try modelContext.save()
        return outcome
    }

    // MARK: Pull

    /// Aplica cambios remotos. Los registros con cambios locales pendientes no se tocan: el siguiente
    /// push detectará el conflicto y devolverá el estado del servidor.
    func applyPulled(_ changes: [RemoteChange], nextCursor: Int, now: Date) throws -> Int {
        let pendingIDs = Set(try modelContext.fetch(FetchDescriptor<SyncOutbox>()).map(\.recordID))
        var applied = 0
        for change in changes {
            guard let entity = SyncEntity(rawValue: change.entity), !pendingIDs.contains(change.id) else { continue }
            let localRevision = try serverRevision(entity: entity, id: change.id) ?? 0
            guard change.revision > localRevision else { continue }
            do {
                try applyRemote(
                    entity: entity,
                    id: change.id,
                    revision: change.revision,
                    deleted: change.deleted,
                    payload: change.payload,
                    now: now
                )
                applied += 1
            } catch {
                modelContext.insert(SyncConflict(
                    entity: entity.rawValue,
                    recordID: change.id,
                    kind: .rejected,
                    message: "invalid_remote_payload",
                    localPayload: nil,
                    serverPayload: try? change.payload.data(),
                    serverRevision: change.revision,
                    now: now
                ))
            }
        }
        let state = try loadState()
        state.cursor = max(state.cursor, nextCursor)
        try modelContext.save()
        return applied
    }

    // MARK: Vinculación

    /// Tras unirse a un grupo, todo lo local se reenvía como nuevo: las revisiones previas
    /// pertenecían a otro grupo o a ninguno.
    func resetForNewGroup(now: Date) throws {
        try clearOutboxAndCursor()
        for session in try modelContext.fetch(FetchDescriptor<WorkoutSession>()) {
            session.serverRevision = nil
            try OutboxWriter.record(session, in: modelContext, now: now)
        }
        for log in try modelContext.fetch(FetchDescriptor<ExerciseLog>()) {
            log.serverRevision = nil
            try OutboxWriter.record(log, in: modelContext, now: now)
        }
        for set in try modelContext.fetch(FetchDescriptor<SetLog>()) {
            set.serverRevision = nil
            try OutboxWriter.record(set, in: modelContext, now: now)
        }
        for metric in try modelContext.fetch(FetchDescriptor<BodyMetric>()) {
            metric.serverRevision = nil
            try OutboxWriter.record(metric, in: modelContext, now: now)
        }
        if let settings = try deviceSettings() {
            settings.preferencesServerRevision = nil
            try OutboxWriter.recordPreferences(settings, in: modelContext, now: now)
        }
        try modelContext.save()
    }

    func clearOutboxAndCursor() throws {
        for entry in try modelContext.fetch(FetchDescriptor<SyncOutbox>()) {
            modelContext.delete(entry)
        }
        let state = try loadState()
        state.cursor = 0
        state.lastErrorCode = nil
        state.consecutiveFailures = 0
        state.nextRetryAt = nil
        try modelContext.save()
    }

    // MARK: Auxiliares por entidad

    private func loadState() throws -> SyncState {
        let id = StableID.syncState
        var descriptor = FetchDescriptor<SyncState>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        if let existing = try modelContext.fetch(descriptor).first { return existing }
        let created = SyncState(id: id)
        modelContext.insert(created)
        return created
    }

    private func deviceSettings() throws -> AppSettings? {
        let id = StableID.deviceSettings
        var descriptor = FetchDescriptor<AppSettings>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func outboxEntry(id: UUID) throws -> SyncOutbox? {
        var descriptor = FetchDescriptor<SyncOutbox>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func deleteOutboxEntries(recordID: UUID) throws {
        let descriptor = FetchDescriptor<SyncOutbox>(predicate: #Predicate { $0.recordID == recordID })
        for entry in try modelContext.fetch(descriptor) {
            modelContext.delete(entry)
        }
    }

    private func session(_ id: UUID) throws -> WorkoutSession? {
        var descriptor = FetchDescriptor<WorkoutSession>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func exerciseLog(_ id: UUID) throws -> ExerciseLog? {
        var descriptor = FetchDescriptor<ExerciseLog>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func setLog(_ id: UUID) throws -> SetLog? {
        var descriptor = FetchDescriptor<SetLog>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func bodyMetric(_ id: UUID) throws -> BodyMetric? {
        var descriptor = FetchDescriptor<BodyMetric>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func serverRevision(entity: SyncEntity, id: UUID) throws -> Int? {
        switch entity {
        case .workoutSession: try session(id)?.serverRevision
        case .exerciseLog: try exerciseLog(id)?.serverRevision
        case .setLog: try setLog(id)?.serverRevision
        case .bodyMetric: try bodyMetric(id)?.serverRevision
        case .preferences: try deviceSettings()?.preferencesServerRevision
        }
    }

    private func raiseServerRevision(entity: SyncEntity, id: UUID, to revision: Int) throws {
        switch entity {
        case .workoutSession:
            if let model = try session(id), (model.serverRevision ?? 0) < revision { model.serverRevision = revision }
        case .exerciseLog:
            if let model = try exerciseLog(id), (model.serverRevision ?? 0) < revision { model.serverRevision = revision }
        case .setLog:
            if let model = try setLog(id), (model.serverRevision ?? 0) < revision { model.serverRevision = revision }
        case .bodyMetric:
            if let model = try bodyMetric(id), (model.serverRevision ?? 0) < revision { model.serverRevision = revision }
        case .preferences:
            if let model = try deviceSettings(), (model.preferencesServerRevision ?? 0) < revision {
                model.preferencesServerRevision = revision
            }
        }
    }

    private func currentPayload(entity: SyncEntity, id: UUID) throws -> Data? {
        switch entity {
        case .workoutSession: try session(id).map { try SyncCodec.encode($0.makePayload()) }
        case .exerciseLog: try exerciseLog(id).map { try SyncCodec.encode($0.makePayload()) }
        case .setLog: try setLog(id).map { try SyncCodec.encode($0.makePayload()) }
        case .bodyMetric: try bodyMetric(id).map { try SyncCodec.encode($0.makePayload()) }
        case .preferences: try deviceSettings().map { try SyncCodec.encode($0.makePreferencesPayload()) }
        }
    }

    private func applyRemote(
        entity: SyncEntity,
        id: UUID,
        revision: Int,
        deleted: Bool,
        payload: JSONValue,
        now: Date
    ) throws {
        let data = try payload.data()
        switch entity {
        case .workoutSession:
            let decoded = try SyncCodec.decode(WorkoutSessionPayload.self, from: data)
            let model = try upsert(existing: session(id), apply: { try $0.apply(decoded) }) {
                WorkoutSession(id: id, profileID: decoded.profileId, workoutTemplateID: decoded.workoutTemplateId, now: now)
            }
            model.deletedAt = deleted ? (model.deletedAt ?? now) : nil
            model.serverRevision = revision

        case .exerciseLog:
            let decoded = try SyncCodec.decode(ExerciseLogPayload.self, from: data)
            let model = try upsert(existing: exerciseLog(id), apply: { try $0.apply(decoded) }) {
                ExerciseLog(
                    id: id,
                    profileID: decoded.profileId,
                    sessionID: decoded.sessionId,
                    exerciseTemplateID: decoded.exerciseTemplateId,
                    now: now
                )
            }
            model.deletedAt = deleted ? (model.deletedAt ?? now) : nil
            model.serverRevision = revision

        case .setLog:
            let decoded = try SyncCodec.decode(SetLogPayload.self, from: data)
            let model = try upsert(existing: setLog(id), apply: { try $0.apply(decoded) }) {
                SetLog(
                    id: id,
                    profileID: decoded.profileId,
                    sessionID: decoded.sessionId,
                    exerciseLogID: decoded.exerciseLogId,
                    exerciseTemplateID: decoded.exerciseTemplateId,
                    setNumber: decoded.setNumber,
                    now: now
                )
            }
            model.deletedAt = deleted ? (model.deletedAt ?? now) : nil
            model.serverRevision = revision

        case .bodyMetric:
            let decoded = try SyncCodec.decode(BodyMetricPayload.self, from: data)
            let model = try upsert(existing: bodyMetric(id), apply: { try $0.apply(decoded) }) {
                BodyMetric(
                    id: id,
                    profileID: decoded.profileId,
                    day: decoded.day,
                    measuredAt: now,
                    weightKg: 0,
                    bodyFatPercent: nil,
                    now: now
                )
            }
            model.deletedAt = deleted ? (model.deletedAt ?? now) : nil
            model.serverRevision = revision

        case .preferences:
            let decoded = try SyncCodec.decode(PreferencesPayload.self, from: data)
            guard let settings = try deviceSettings() else { return }
            if !deleted {
                try settings.apply(decoded)
            }
            settings.preferencesServerRevision = revision
        }
    }

    /// Aplica un payload remoto; si falla, un registro recién creado se descarta para no persistir
    /// un modelo a medio rellenar.
    private func upsert<Model: PersistentModel>(
        existing: Model?,
        apply: (Model) throws -> Void,
        make: () -> Model
    ) throws -> Model {
        if let existing {
            try apply(existing)
            return existing
        }
        let created = make()
        modelContext.insert(created)
        do {
            try apply(created)
        } catch {
            modelContext.delete(created)
            throw error
        }
        return created
    }
}
