import CryptoKit
import Foundation

/// UUID versión 5 (RFC 9562): el mismo nombre produce siempre el mismo identificador.
/// Se usa para semillas, perfiles y registros cuyo duplicado entre dispositivos sería un error.
enum DeterministicUUID {
    static let appNamespace = UUID(uuidString: "6F1C3E0A-8B2D-4D6E-9A41-3C5B7E9F2A10")!

    static func make(_ name: String, namespace: UUID = appNamespace) -> UUID {
        var data = withUnsafeBytes(of: namespace.uuid) { Data($0) }
        data.append(contentsOf: Array(name.utf8))
        var bytes = Array(Insecure.SHA1.hash(data: data).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return UUID(uuid: (
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
            bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
        ))
    }
}

/// Identificadores estables de la app. Cambiar estas claves rompería el histórico sincronizado.
enum StableID {
    static let deviceSettings = DeterministicUUID.make("settings.device")
    static let sharedPreferences = DeterministicUUID.make("preferences.shared")
    static let syncState = DeterministicUUID.make("sync.state")

    static func profile(_ key: String) -> UUID { DeterministicUUID.make("profile.\(key)") }
    static func workoutTemplate(_ key: String) -> UUID { DeterministicUUID.make("training.workout.\(key)") }
    static func exerciseTemplate(_ key: String) -> UUID { DeterministicUUID.make("training.exercise.\(key)") }
    static func setTarget(exerciseKey: String, setNumber: Int) -> UUID {
        DeterministicUUID.make("training.set.\(exerciseKey).\(setNumber)")
    }
    static func planNote(planKey: String, key: String) -> UUID { DeterministicUUID.make("plan-note.\(planKey).\(key)") }
    static func meal(_ key: String) -> UUID { DeterministicUUID.make("diet.meal.\(key)") }
    static func foodCategory(_ key: String) -> UUID { DeterministicUUID.make("diet.category.\(key)") }
    static func foodOption(categoryKey: String, alternative: Int, component: Int) -> UUID {
        DeterministicUUID.make("diet.option.\(categoryKey).\(alternative).\(component)")
    }

    /// Un registro de ejercicio por sesión: dos dispositivos que abren la misma sesión no lo duplican.
    static func exerciseLog(sessionID: UUID, exerciseTemplateID: UUID) -> UUID {
        DeterministicUUID.make("exercise-log.\(sessionID.uuidString).\(exerciseTemplateID.uuidString)")
    }

    static func setLog(exerciseLogID: UUID, setNumber: Int) -> UUID {
        DeterministicUUID.make("set-log.\(exerciseLogID.uuidString).\(setNumber)")
    }

    /// Una métrica corporal por perfil y día local.
    static func bodyMetric(profileID: UUID, day: String) -> UUID {
        DeterministicUUID.make("body-metric.\(profileID.uuidString).\(day)")
    }
}
