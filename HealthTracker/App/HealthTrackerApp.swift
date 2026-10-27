import SwiftUI

@main
struct HealthTrackerApp: App {
    @State private var environment = AppEnvironment.makeLive()

    var body: some Scene {
        let engine = environment.sync.engine
        let backgroundSyncEnabled = environment.configuration.networkSyncEnabled
        WindowGroup {
            RootView()
                .environment(environment)
                .modelContainer(environment.modelContainer)
        }
        .backgroundTask(.appRefresh(BackgroundRefresh.taskIdentifier)) {
            guard backgroundSyncEnabled else { return }
            BackgroundRefresh.schedule()
            _ = await engine.synchronize()
        }
    }
}
