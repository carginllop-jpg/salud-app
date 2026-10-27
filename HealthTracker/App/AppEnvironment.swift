import Foundation
import Observation
import os
import SwiftData
import SwiftUI

/// Raíz de composición: crea el almacén, los repositorios y la sincronización, y guarda el perfil activo.
@MainActor
@Observable
final class AppEnvironment {
    let configuration: LaunchConfiguration
    let modelContainer: ModelContainer
    let settingsRepository: SwiftDataSettingsRepository
    let trainingRepository: SwiftDataTrainingRepository
    let dietRepository: SwiftDataDietRepository
    let metricsRepository: SwiftDataMetricsRepository
    let progressRepository: SwiftDataProgressRepository
    let sync: SyncCoordinator

    private(set) var selectedProfile: UserProfile? = nil
    private(set) var startupError: String? = nil

    private static let logger = Logger(subsystem: "dev.healthtracker.app", category: "app")

    init(
        configuration: LaunchConfiguration,
        container: ModelContainer,
        credentials: any CredentialStore,
        api: any SyncAPI,
        clock: @escaping () -> Date = { Date() }
    ) {
        self.configuration = configuration
        self.modelContainer = container
        let context = container.mainContext
        let coordinator = SyncCoordinator(
            engine: SyncEngine(store: SyncStore(modelContext: context), api: api, credentials: credentials),
            isEnabled: configuration.networkSyncEnabled
        )
        self.sync = coordinator
        let notify: @MainActor () -> Void = { [weak coordinator] in coordinator?.localChangeCommitted() }
        settingsRepository = SwiftDataSettingsRepository(context: context, clock: clock, onLocalChange: notify)
        trainingRepository = SwiftDataTrainingRepository(context: context, clock: clock, onLocalChange: notify)
        dietRepository = SwiftDataDietRepository(context: context, clock: clock, onLocalChange: notify)
        metricsRepository = SwiftDataMetricsRepository(context: context, clock: clock, onLocalChange: notify)
        progressRepository = SwiftDataProgressRepository(context: context, clock: clock, onLocalChange: notify)
        bootstrap()
    }

    static func makeLive() -> AppEnvironment {
        let configuration = LaunchConfiguration.current()
        let credentials: any CredentialStore = configuration.networkSyncEnabled
            ? KeychainCredentialStore()
            : InMemoryCredentialStore()
        do {
            let container = try PersistenceStore.makeContainer(
                location: configuration.storeLocation,
                resetBeforeOpening: configuration.resetData && configuration.isUITesting
            )
            return AppEnvironment(
                configuration: configuration,
                container: container,
                credentials: credentials,
                api: URLSessionSyncAPI()
            )
        } catch {
            logger.fault("No se pudo abrir el almacén: \(String(describing: error), privacy: .public)")
            let fallback = try? PersistenceStore.makeContainer(location: .inMemory)
            guard let fallback else {
                preconditionFailure("SwiftData no puede crear ni siquiera un almacén en memoria.")
            }
            let environment = AppEnvironment(
                configuration: configuration,
                container: fallback,
                credentials: InMemoryCredentialStore(),
                api: URLSessionSyncAPI()
            )
            environment.startupError = String(
                localized: "No se pudo abrir la base de datos local. Tus datos no se han borrado. Reinicia la app; si persiste, actualízala."
            )
            return environment
        }
    }

    private func bootstrap() {
        do {
            try SeedImporter(context: modelContainer.mainContext).importIfNeeded()
            let settings = try settingsRepository.settings()
            if let id = settings.selectedProfileID {
                selectedProfile = try settingsRepository.profile(id: id)
            }
        } catch {
            Self.logger.fault("Error al preparar los datos iniciales: \(String(describing: error), privacy: .public)")
            startupError = String(localized: "No se pudieron cargar los planes incluidos en la app.")
        }
    }

    // MARK: Perfil

    func select(_ profile: UserProfile) {
        do {
            try settingsRepository.selectProfile(profile.id)
            selectedProfile = profile
        } catch {
            Self.logger.error("No se pudo guardar el perfil seleccionado.")
        }
    }

    func returnToProfileSelection() {
        do {
            try settingsRepository.selectProfile(nil)
        } catch {
            Self.logger.error("No se pudo limpiar el perfil seleccionado.")
        }
        selectedProfile = nil
    }

    func handleScenePhase(_ phase: ScenePhase) {
        switch phase {
        case .active: sync.appBecameActive()
        case .background: sync.appEnteredBackground()
        default: break
        }
    }

    // MARK: Desarrollo

    /// Solo disponible en compilaciones DEBUG: reimporta las semillas sin tocar registros de usuario.
    func reloadSeeds() throws {
        guard configuration.allowsSeedReload else { return }
        try SeedImporter(context: modelContainer.mainContext).importIfNeeded(force: true)
        sync.localChangeCommitted()
    }
}
