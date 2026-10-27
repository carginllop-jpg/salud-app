import Foundation
import SwiftData
import Testing
@testable import HealthTracker

/// Reloj controlable para pruebas.
final class TestClock: @unchecked Sendable {
    private let lock = NSLock()
    private var current: Date

    init(_ start: Date = Date(timeIntervalSince1970: 1_793_000_000)) {
        current = start
    }

    var now: Date {
        lock.lock()
        defer { lock.unlock() }
        return current
    }

    func advance(by seconds: TimeInterval) {
        lock.lock()
        current = current.addingTimeInterval(seconds)
        lock.unlock()
    }
}

/// Almacén SwiftData con semillas y repositorios listos para usar.
@MainActor
final class TestEnvironment {
    let container: ModelContainer
    let context: ModelContext
    let clock: TestClock
    let settings: SwiftDataSettingsRepository
    let training: SwiftDataTrainingRepository
    let diet: SwiftDataDietRepository
    let metrics: SwiftDataMetricsRepository
    let progress: SwiftDataProgressRepository

    init(location: PersistenceStore.Location = .inMemory, clock: TestClock = TestClock()) throws {
        container = try PersistenceStore.makeContainer(location: location)
        context = container.mainContext
        self.clock = clock
        let now = { clock.now }
        settings = SwiftDataSettingsRepository(context: context, clock: now)
        training = SwiftDataTrainingRepository(context: context, clock: now)
        diet = SwiftDataDietRepository(context: context, clock: now)
        metrics = SwiftDataMetricsRepository(context: context, clock: now)
        progress = SwiftDataProgressRepository(context: context, clock: now)
        try SeedImporter(context: context, bundle: .main).importIfNeeded(now: clock.now)
    }

    var cristian: UserProfile {
        get throws { try #require(try settings.profile(id: StableID.profile("cristian"))) }
    }

    var carlos: UserProfile {
        get throws { try #require(try settings.profile(id: StableID.profile("carlos"))) }
    }

    func template(dayIndex: Int) throws -> WorkoutTemplate {
        let templates = try training.workoutTemplates(planKey: try cristian.trainingPlanKey)
        return try #require(templates.first { $0.dayIndex == dayIndex })
    }

    func firstExercise(dayIndex: Int) throws -> ExerciseTemplate {
        try #require(try training.exercises(workoutTemplateID: template(dayIndex: dayIndex).id).first)
    }

    /// Abre una sesión, registra las series indicadas en el primer ejercicio y la finaliza.
    @discardableResult
    func completeSession(
        profile: UserProfile,
        dayIndex: Int,
        sets: [(weight: Decimal, reps: Int)],
        advance seconds: TimeInterval = 3600
    ) throws -> WorkoutSession {
        clock.advance(by: seconds)
        let session = try training.openSession(profileID: profile.id, workoutTemplateID: template(dayIndex: dayIndex).id)
        let exercise = try firstExercise(dayIndex: dayIndex)
        for (index, set) in sets.enumerated() {
            try training.saveSet(
                SetEntry(weightKg: set.weight, reps: set.reps, rir: nil, completed: true),
                setNumber: index + 1,
                exerciseTemplateID: exercise.id,
                in: session
            )
        }
        try training.finish(session)
        return session
    }

    func outboxEntries() throws -> [SyncOutbox] {
        try context.fetch(FetchDescriptor<SyncOutbox>(sortBy: [SortDescriptor(\SyncOutbox.createdAt)]))
    }

    func makeEngine(server: FakeSyncServer, credentials: any CredentialStore) -> SyncEngine {
        let clock = self.clock
        return SyncEngine(
            store: SyncStore(modelContext: context),
            api: server,
            credentials: credentials,
            backoff: BackoffPolicy(baseDelay: 10, maximumDelay: 600, jitterRange: 1...1),
            clock: { clock.now },
            randomUnit: { 1 }
        )
    }
}

/// Servidor en memoria con la misma semántica que el Worker: revisiones, cursor monotónico,
/// idempotencia por clave, conflictos por revisión base y tombstones.
actor FakeSyncServer: SyncAPI {
    struct StoredRecord: Equatable {
        var entity: String
        var revision: Int
        var cursor: Int
        var deleted: Bool
        var payload: JSONValue
    }

    let groupID = UUID()
    private var records: [UUID: StoredRecord] = [:]
    private var idempotency: [UUID: (recordID: UUID, revision: Int, cursor: Int)] = [:]
    private var cursor = 0
    private var pendingFailures: [SyncAPIError] = []
    private var dropResponsesAfterApplying = 0
    private(set) var pushedMutations: [MutationRequest] = []

    func failNextRequests(with errors: [SyncAPIError]) {
        pendingFailures = errors
    }

    /// Aplica el siguiente push pero simula que la respuesta se pierde por la red.
    func loseNextPushResponse() {
        dropResponsesAfterApplying += 1
    }

    func record(_ id: UUID) -> StoredRecord? {
        records[id]
    }

    func recordCount() -> Int {
        records.count
    }

    /// Simula un cambio hecho por otro dispositivo del grupo.
    @discardableResult
    func remoteWrite(entity: SyncEntity, id: UUID, payload: JSONValue, deleted: Bool = false) -> Int {
        cursor += 1
        let revision = (records[id]?.revision ?? 0) + 1
        records[id] = StoredRecord(entity: entity.rawValue, revision: revision, cursor: cursor, deleted: deleted, payload: payload)
        return revision
    }

    func createGroup(serverURL: URL, deviceName: String) throws -> SyncCredentials {
        try failIfNeeded()
        return SyncCredentials(serverURL: serverURL, groupID: groupID, deviceID: UUID(), token: String(repeating: "a", count: 43))
    }

    func redeemPairingCode(serverURL: URL, code: String, deviceName: String) throws -> SyncCredentials {
        try failIfNeeded()
        return SyncCredentials(serverURL: serverURL, groupID: groupID, deviceID: UUID(), token: String(repeating: "b", count: 43))
    }

    func createPairingCode(credentials: SyncCredentials) throws -> PairingCode {
        try failIfNeeded()
        return PairingCode(code: "ABCD-EFGH", expiresAt: Date().addingTimeInterval(600))
    }

    func listDevices(credentials: SyncCredentials) throws -> [RemoteDevice] {
        try failIfNeeded()
        return []
    }

    func revokeDevice(_ deviceID: UUID, credentials: SyncCredentials) throws {
        try failIfNeeded()
    }

    func push(_ mutations: [MutationRequest], credentials: SyncCredentials) throws -> [PushResult] {
        try failIfNeeded()
        pushedMutations.append(contentsOf: mutations)
        let results = mutations.map(apply)
        if dropResponsesAfterApplying > 0 {
            dropResponsesAfterApplying -= 1
            throw SyncAPIError.offline
        }
        return results
    }

    func pull(cursor after: Int, limit: Int, credentials: SyncCredentials) throws -> PullResponse {
        try failIfNeeded()
        let ordered = records
            .filter { $0.value.cursor > after }
            .sorted { $0.value.cursor < $1.value.cursor }
        let page = ordered.prefix(limit)
        let changes = page.map { id, record in
            RemoteChange(
                entity: record.entity,
                id: id,
                revision: record.revision,
                cursor: record.cursor,
                deleted: record.deleted,
                payload: record.payload,
                updatedAt: WireDate.string(Date())
            )
        }
        return PullResponse(changes: changes, nextCursor: page.last?.value.cursor ?? after, hasMore: ordered.count > limit)
    }

    private func apply(_ mutation: MutationRequest) -> PushResult {
        if let previous = idempotency[mutation.idempotencyKey] {
            return PushResult(
                idempotencyKey: mutation.idempotencyKey,
                entity: mutation.entity,
                id: previous.recordID,
                status: .applied,
                revision: previous.revision,
                cursor: previous.cursor,
                server: nil,
                error: nil
            )
        }
        if let current = records[mutation.id], mutation.baseRevision != current.revision {
            return PushResult(
                idempotencyKey: mutation.idempotencyKey,
                entity: mutation.entity,
                id: mutation.id,
                status: .conflict,
                revision: nil,
                cursor: nil,
                server: ServerRecord(
                    revision: current.revision,
                    cursor: current.cursor,
                    deleted: current.deleted,
                    payload: current.payload,
                    updatedAt: WireDate.string(Date())
                ),
                error: nil
            )
        }
        cursor += 1
        let revision = (records[mutation.id]?.revision ?? 0) + 1
        records[mutation.id] = StoredRecord(
            entity: mutation.entity,
            revision: revision,
            cursor: cursor,
            deleted: mutation.deleted,
            payload: mutation.payload
        )
        idempotency[mutation.idempotencyKey] = (mutation.id, revision, cursor)
        return PushResult(
            idempotencyKey: mutation.idempotencyKey,
            entity: mutation.entity,
            id: mutation.id,
            status: .applied,
            revision: revision,
            cursor: cursor,
            server: nil,
            error: nil
        )
    }

    private func failIfNeeded() throws {
        if !pendingFailures.isEmpty {
            throw pendingFailures.removeFirst()
        }
    }
}

extension SyncCredentials {
    static func test(groupID: UUID = UUID()) -> SyncCredentials {
        SyncCredentials(
            serverURL: URL(string: "https://sync.example.test")!,
            groupID: groupID,
            deviceID: UUID(),
            token: String(repeating: "t", count: 43)
        )
    }
}
