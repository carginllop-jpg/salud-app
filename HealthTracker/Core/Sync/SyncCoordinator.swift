import BackgroundTasks
import Foundation
import Network
import Observation
import os

enum SyncDisplayStatus: Equatable {
    case local
    case syncing
    case synced
    case error(String)

    var label: String {
        switch self {
        case .local: String(localized: "Local")
        case .syncing: String(localized: "Sincronizando")
        case .synced: String(localized: "Sincronizado")
        case .error: String(localized: "Error de sincronización")
        }
    }
}

/// Puente entre la interfaz y `SyncEngine`. Nunca bloquea la captura de datos: todos los
/// disparadores son asíncronos y los fallos de red se muestran como estado "Local".
@MainActor
@Observable
final class SyncCoordinator {
    private(set) var status: SyncDisplayStatus = .local
    private(set) var isLinked = false
    private(set) var snapshot: SyncStatusSnapshot?
    /// Se incrementa cuando la sincronización modifica datos locales para que las pantallas recarguen.
    private(set) var dataVersion = 0

    @ObservationIgnored let engine: SyncEngine
    @ObservationIgnored private let isEnabled: Bool
    @ObservationIgnored private let debounce: Duration
    @ObservationIgnored private var debounceTask: Task<Void, Never>?
    @ObservationIgnored private var connectivityTask: Task<Void, Never>?
    @ObservationIgnored private var started = false

    init(engine: SyncEngine, isEnabled: Bool, debounce: Duration = .seconds(3)) {
        self.engine = engine
        self.isEnabled = isEnabled
        self.debounce = debounce
    }

    var isNetworkEnabled: Bool { isEnabled }

    func start() {
        guard !started else { return }
        started = true
        guard isEnabled else { return }
        connectivityTask = Task { [weak self] in
            var previous: Bool?
            for await connected in ConnectivityMonitor.updates() {
                guard let self else { return }
                if connected, previous == false {
                    await self.synchronize()
                }
                previous = connected
            }
        }
        Task { await synchronize() }
    }

    func appBecameActive() {
        guard isEnabled, started else { return }
        Task { await synchronize() }
    }

    func appEnteredBackground() {
        guard isEnabled, isLinked else { return }
        BackgroundRefresh.schedule()
    }

    /// Llamado por los repositorios después de cada guardado local.
    func localChangeCommitted() {
        Task { await refreshSnapshot() }
        guard isEnabled else { return }
        debounceTask?.cancel()
        let delay = debounce
        debounceTask = Task { [weak self] in
            try? await Task.sleep(for: delay)
            guard !Task.isCancelled else { return }
            await self?.synchronize()
        }
    }

    func synchronize(force: Bool = false) async {
        guard isEnabled else {
            await refreshSnapshot()
            return
        }
        isLinked = await engine.linkedCredentials() != nil
        guard isLinked else {
            status = .local
            await refreshSnapshot()
            return
        }
        let previous = status
        status = .syncing
        let outcome = await engine.synchronize(force: force)
        switch outcome {
        case .notLinked:
            isLinked = false
            status = .local
        case .alreadyRunning, .deferred:
            status = previous == .syncing ? .local : previous
        case let .succeeded(changedLocalData):
            status = .synced
            if changedLocalData { dataVersion += 1 }
        case let .failed(error, _):
            status = error.isOffline ? .local : .error(error.userMessage)
        }
        await refreshSnapshot()
    }

    func refreshSnapshot() async {
        snapshot = try? await engine.snapshot()
    }

    // MARK: Vinculación

    func createGroup(serverURL: URL, deviceName: String) async throws {
        try await engine.createGroup(serverURL: serverURL, deviceName: deviceName)
        isLinked = true
        await synchronize(force: true)
    }

    func joinGroup(serverURL: URL, code: String, deviceName: String) async throws {
        try await engine.joinGroup(serverURL: serverURL, code: code, deviceName: deviceName)
        isLinked = true
        await synchronize(force: true)
    }

    func createPairingCode() async throws -> PairingCode {
        try await engine.createPairingCode()
    }

    func devices() async throws -> [RemoteDevice] {
        try await engine.devices()
    }

    func revokeDevice(_ id: UUID) async throws {
        try await engine.revokeDevice(id)
        isLinked = await engine.linkedCredentials() != nil
        if !isLinked { status = .local }
        await refreshSnapshot()
    }

    func unlink() async throws {
        try await engine.unlink()
        isLinked = false
        status = .local
        await refreshSnapshot()
    }

    func linkedServerURL() async -> URL? {
        await engine.linkedCredentials()?.serverURL
    }
}

enum ConnectivityMonitor {
    static func updates() -> AsyncStream<Bool> {
        AsyncStream { continuation in
            let box = PathMonitorBox()
            box.monitor.pathUpdateHandler = { path in
                continuation.yield(path.status == .satisfied)
            }
            continuation.onTermination = { _ in
                box.monitor.cancel()
            }
            box.monitor.start(queue: DispatchQueue(label: "dev.healthtracker.connectivity"))
        }
    }
}

/// `NWPathMonitor` es seguro entre hilos según la documentación de Network.
private final class PathMonitorBox: @unchecked Sendable {
    let monitor = NWPathMonitor()
}

enum BackgroundRefresh {
    static let taskIdentifier = "dev.healthtracker.app.sync"
    private static let logger = Logger(subsystem: "dev.healthtracker.app", category: "background")

    /// iOS decide cuándo ejecutarla; puede no ejecutarse nunca si el usuario no abre la app.
    static func schedule(after interval: TimeInterval = 30 * 60) {
        let request = BGAppRefreshTaskRequest(identifier: taskIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: interval)
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            logger.debug("No se pudo programar la actualización en segundo plano: \(error.localizedDescription, privacy: .public)")
        }
    }
}
