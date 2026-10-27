import Foundation
import os

enum SyncOutcome: Equatable, Sendable {
    case notLinked
    case alreadyRunning
    case deferred(until: Date)
    case succeeded(changedLocalData: Bool)
    case failed(SyncAPIError, nextRetryAt: Date)
}

/// Orquesta push → pull. Es un actor porque protege el estado compartido de la sincronización
/// (ejecución única, reintentos) frente a disparadores concurrentes: primer plano, guardado,
/// conectividad y tareas en segundo plano.
actor SyncEngine {
    static let pushBatchSize = 100
    static let pullPageSize = 200
    private static let maxPushRounds = 20
    private static let maxPullPages = 50
    private static let logger = Logger(subsystem: "dev.healthtracker.app", category: "sync")

    private let store: SyncStore
    private let api: any SyncAPI
    private let credentials: any CredentialStore
    private let backoff: BackoffPolicy
    private let clock: @Sendable () -> Date
    private let randomUnit: @Sendable () -> Double
    private var isRunning = false
    private var rerunRequested = false

    init(
        store: SyncStore,
        api: any SyncAPI,
        credentials: any CredentialStore,
        backoff: BackoffPolicy = .standard,
        clock: @escaping @Sendable () -> Date = { Date() },
        randomUnit: @escaping @Sendable () -> Double = { Double.random(in: 0...1) }
    ) {
        self.store = store
        self.api = api
        self.credentials = credentials
        self.backoff = backoff
        self.clock = clock
        self.randomUnit = randomUnit
    }

    // MARK: Estado

    func linkedCredentials() -> SyncCredentials? {
        do {
            return try credentials.load()
        } catch {
            Self.logger.error("No se pudieron leer las credenciales: \(String(describing: error), privacy: .public)")
            return nil
        }
    }

    func snapshot() async throws -> SyncStatusSnapshot {
        try await store.snapshot()
    }

    // MARK: Ciclo de sincronización

    /// `force` ignora la espera de backoff (acción explícita del usuario).
    func synchronize(force: Bool = false) async -> SyncOutcome {
        guard let credentials = linkedCredentials() else { return .notLinked }
        if isRunning {
            rerunRequested = true
            return .alreadyRunning
        }
        // Se marca antes de cualquier suspensión para que una llamada reentrante no arranque otro ciclo.
        isRunning = true
        defer { isRunning = false }
        if !force, let next = try? await store.snapshot().nextRetryAt, next > clock() {
            return .deferred(until: next)
        }

        var changedLocalData = false
        repeat {
            rerunRequested = false
            do {
                try await store.recordAttempt(now: clock())
                changedLocalData = try await pushAll(credentials: credentials) || changedLocalData
                changedLocalData = try await pullAll(credentials: credentials) || changedLocalData
                try await store.recordSuccess(now: clock())
            } catch {
                let apiError = (error as? SyncAPIError) ?? .invalidResponse
                Self.logger.notice("Sincronización fallida: \(apiError.diagnosticCode, privacy: .public)")
                let minimumDelay: TimeInterval? = apiError.isUnauthorized ? backoff.maximumDelay : apiError.retryAfter
                let next = (try? await store.recordFailure(
                    code: apiError.diagnosticCode,
                    now: clock(),
                    policy: backoff,
                    randomUnit: randomUnit(),
                    minimumDelay: minimumDelay
                )) ?? clock().addingTimeInterval(backoff.baseDelay)
                return .failed(apiError, nextRetryAt: next)
            }
        } while rerunRequested
        return .succeeded(changedLocalData: changedLocalData)
    }

    private func pushAll(credentials: SyncCredentials) async throws -> Bool {
        var changed = false
        for _ in 0..<Self.maxPushRounds {
            let batch = try await store.prepareBatch(limit: Self.pushBatchSize, now: clock())
            if batch.isEmpty { break }
            let results = try await api.push(batch.map(\.request), credentials: credentials)
            let outcome = try await store.applyPushResults(results, prepared: batch, now: clock())
            changed = changed || outcome.changedLocalData
            if outcome.applied + outcome.conflicts + outcome.rejected == 0 { break }
        }
        return changed
    }

    private func pullAll(credentials: SyncCredentials) async throws -> Bool {
        var cursor = try await store.cursor()
        var changed = false
        for _ in 0..<Self.maxPullPages {
            let page = try await api.pull(cursor: cursor, limit: Self.pullPageSize, credentials: credentials)
            let applied = try await store.applyPulled(page.changes, nextCursor: page.nextCursor, now: clock())
            changed = changed || applied > 0
            cursor = page.nextCursor
            if !page.hasMore { break }
        }
        return changed
    }

    // MARK: Vinculación

    func createGroup(serverURL: URL, deviceName: String) async throws {
        let created = try await api.createGroup(serverURL: serverURL, deviceName: deviceName)
        try credentials.save(created)
        try await store.resetForNewGroup(now: clock())
    }

    func joinGroup(serverURL: URL, code: String, deviceName: String) async throws {
        let joined = try await api.redeemPairingCode(serverURL: serverURL, code: code, deviceName: deviceName)
        try credentials.save(joined)
        try await store.resetForNewGroup(now: clock())
    }

    func createPairingCode() async throws -> PairingCode {
        guard let credentials = linkedCredentials() else { throw SyncAPIError.notLinked }
        return try await api.createPairingCode(credentials: credentials)
    }

    func devices() async throws -> [RemoteDevice] {
        guard let credentials = linkedCredentials() else { throw SyncAPIError.notLinked }
        return try await api.listDevices(credentials: credentials)
    }

    func revokeDevice(_ deviceID: UUID) async throws {
        guard let credentials = linkedCredentials() else { throw SyncAPIError.notLinked }
        try await api.revokeDevice(deviceID, credentials: credentials)
        if deviceID == credentials.deviceID {
            try await forgetLink()
        }
    }

    /// Revoca este dispositivo en el servidor si es posible y elimina el vínculo local.
    /// Los datos de entrenamiento y métricas permanecen en el dispositivo.
    func unlink() async throws {
        if let credentials = linkedCredentials() {
            do {
                try await api.revokeDevice(credentials.deviceID, credentials: credentials)
            } catch {
                Self.logger.notice("No se pudo revocar en el servidor; se desvincula localmente.")
            }
        }
        try await forgetLink()
    }

    private func forgetLink() async throws {
        try credentials.delete()
        try await store.clearOutboxAndCursor()
    }
}
