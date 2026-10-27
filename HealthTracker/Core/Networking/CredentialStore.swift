import Foundation
import os
import Security

protocol CredentialStore: Sendable {
    func load() throws -> SyncCredentials?
    func save(_ credentials: SyncCredentials) throws
    func delete() throws
}

enum KeychainError: Error, Equatable {
    case unexpectedStatus(OSStatus)
    case corruptedItem
}

/// Guarda el token del dispositivo en Keychain. Accesible tras el primer desbloqueo para que
/// la actualización en segundo plano pueda sincronizar; nunca se migra a otro dispositivo.
struct KeychainCredentialStore: CredentialStore {
    let service: String
    private let account = "device-credentials"

    init(service: String = "dev.healthtracker.sync") {
        self.service = service
    }

    func load() throws -> SyncCredentials? {
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw KeychainError.unexpectedStatus(status) }
        guard let data = item as? Data else { throw KeychainError.corruptedItem }
        do {
            return try JSONDecoder().decode(SyncCredentials.self, from: data)
        } catch {
            throw KeychainError.corruptedItem
        }
    }

    func save(_ credentials: SyncCredentials) throws {
        let data = try JSONEncoder().encode(credentials)
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let updateStatus = SecItemUpdate(baseQuery() as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecSuccess { return }
        guard updateStatus == errSecItemNotFound else { throw KeychainError.unexpectedStatus(updateStatus) }
        var query = baseQuery()
        query.merge(attributes) { _, new in new }
        let addStatus = SecItemAdd(query as CFDictionary, nil)
        guard addStatus == errSecSuccess else { throw KeychainError.unexpectedStatus(addStatus) }
    }

    func delete() throws {
        let status = SecItemDelete(baseQuery() as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainError.unexpectedStatus(status)
        }
    }

    private func baseQuery() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}

/// Almacén en memoria para pruebas y para el modo de pruebas de UI.
final class InMemoryCredentialStore: CredentialStore {
    private let storage: OSAllocatedUnfairLock<SyncCredentials?>

    init(initial: SyncCredentials? = nil) {
        storage = OSAllocatedUnfairLock(initialState: initial)
    }

    func load() throws -> SyncCredentials? {
        storage.withLock { $0 }
    }

    func save(_ credentials: SyncCredentials) throws {
        storage.withLock { $0 = credentials }
    }

    func delete() throws {
        storage.withLock { $0 = nil }
    }
}
