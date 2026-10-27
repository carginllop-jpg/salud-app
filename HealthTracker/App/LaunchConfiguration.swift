import Foundation

/// Modos de arranque. Las pruebas de UI usan un almacén separado y sin red para no tocar datos reales.
struct LaunchConfiguration: Equatable, Sendable {
    static let uiTestingArgument = "-ui-testing"
    static let resetDataArgument = "-reset-data"

    let isUITesting: Bool
    let resetData: Bool
    let isUnitTesting: Bool

    static func current(processInfo: ProcessInfo = .processInfo) -> LaunchConfiguration {
        let arguments = processInfo.arguments
        return LaunchConfiguration(
            isUITesting: arguments.contains(uiTestingArgument),
            resetData: arguments.contains(resetDataArgument),
            isUnitTesting: processInfo.environment["XCTestConfigurationFilePath"] != nil
        )
    }

    var storeLocation: PersistenceStore.Location {
        if isUnitTesting { return .inMemory }
        if isUITesting { return .named("UITests") }
        return .standard
    }

    var networkSyncEnabled: Bool { !isUITesting && !isUnitTesting }

    var allowsSeedReload: Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }
}
