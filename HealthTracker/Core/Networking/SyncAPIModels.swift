import Foundation

struct SyncCredentials: Codable, Equatable, Sendable {
    let serverURL: URL
    let groupID: UUID
    let deviceID: UUID
    let token: String
}

struct DeviceRegistration: Decodable, Sendable {
    let groupId: UUID
    let deviceId: UUID
    let token: String
}

struct PairingCode: Equatable, Sendable {
    let code: String
    let expiresAt: Date
}

struct PairingCodeResponse: Decodable, Sendable {
    let code: String
    let expiresAt: String
}

struct RemoteDevice: Decodable, Identifiable, Equatable, Sendable {
    let id: UUID
    let name: String
    let createdAt: String
    let lastSeenAt: String?
    let revokedAt: String?
    let current: Bool

    var isRevoked: Bool { revokedAt != nil }
    var lastSeenDate: Date? { lastSeenAt.flatMap(WireDate.date) }
}

struct DeviceListResponse: Decodable, Sendable {
    let devices: [RemoteDevice]
}

struct MutationRequest: Encodable, Equatable, Sendable {
    let idempotencyKey: UUID
    let entity: String
    let id: UUID
    let baseRevision: Int?
    let deleted: Bool
    let payload: JSONValue

    enum CodingKeys: String, CodingKey {
        case idempotencyKey, entity, id, baseRevision, deleted, payload
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(idempotencyKey.uuidString.lowercased(), forKey: .idempotencyKey)
        try container.encode(entity, forKey: .entity)
        try container.encode(id.uuidString.lowercased(), forKey: .id)
        try container.encode(baseRevision, forKey: .baseRevision)
        try container.encode(deleted, forKey: .deleted)
        try container.encode(payload, forKey: .payload)
    }
}

struct PushRequest: Encodable, Sendable {
    let mutations: [MutationRequest]
}

struct ServerRecord: Decodable, Equatable, Sendable {
    let revision: Int
    let cursor: Int
    let deleted: Bool
    let payload: JSONValue
    let updatedAt: String
}

struct APIErrorBody: Decodable, Equatable, Sendable {
    let code: String
    let message: String
}

struct PushResult: Decodable, Equatable, Sendable {
    enum Status: String, Decodable, Sendable {
        case applied
        case conflict
        case rejected
    }

    let idempotencyKey: UUID
    let entity: String
    let id: UUID
    let status: Status
    let revision: Int?
    let cursor: Int?
    let server: ServerRecord?
    let error: APIErrorBody?
}

struct PushResponse: Decodable, Sendable {
    let results: [PushResult]
}

struct RemoteChange: Decodable, Equatable, Sendable {
    let entity: String
    let id: UUID
    let revision: Int
    let cursor: Int
    let deleted: Bool
    let payload: JSONValue
    let updatedAt: String
}

struct PullResponse: Decodable, Sendable {
    let changes: [RemoteChange]
    let nextCursor: Int
    let hasMore: Bool
}

struct APIErrorEnvelope: Decodable, Sendable {
    let error: APIErrorBody
}

enum SyncAPIError: Error, Equatable, Sendable {
    case offline
    case transport(code: Int)
    case server(status: Int, code: String, retryAfter: TimeInterval?)
    case invalidResponse
    case invalidServerURL
    case notLinked

    var isOffline: Bool {
        switch self {
        case .offline: true
        default: false
        }
    }

    var isUnauthorized: Bool {
        if case .server(status: 401, _, _) = self { return true }
        return false
    }

    var retryAfter: TimeInterval? {
        if case let .server(_, _, retryAfter) = self { return retryAfter }
        return nil
    }

    /// Código estable para diagnóstico. Nunca incluye datos de usuario.
    var diagnosticCode: String {
        switch self {
        case .offline: "offline"
        case let .transport(code): "transport_\(code)"
        case let .server(status, code, _): "\(status)_\(code)"
        case .invalidResponse: "invalid_response"
        case .invalidServerURL: "invalid_server_url"
        case .notLinked: "not_linked"
        }
    }

    var userMessage: String {
        switch self {
        case .offline:
            String(localized: "Sin conexión. Los cambios se guardan en el dispositivo.")
        case .transport:
            String(localized: "No se pudo contactar con el servidor.")
        case let .server(status, code, _):
            switch (status, code) {
            case (401, _): String(localized: "Este dispositivo ya no está autorizado. Vuelve a vincularlo.")
            case (400, "invalid_pairing_code"): String(localized: "Código incorrecto, usado o caducado.")
            case (429, _): String(localized: "Demasiados intentos. Espera un momento.")
            default: String(localized: "El servidor respondió con un error (\(status)).")
            }
        case .invalidResponse:
            String(localized: "Respuesta del servidor no válida.")
        case .invalidServerURL:
            String(localized: "La dirección del servidor no es válida. Usa https://")
        case .notLinked:
            String(localized: "Este dispositivo no está vinculado.")
        }
    }

    static func from(_ error: URLError) -> SyncAPIError {
        switch error.code {
        case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff:
            .offline
        default:
            .transport(code: error.code.rawValue)
        }
    }
}

enum ServerURLValidator {
    /// Exige HTTPS salvo para hosts locales de desarrollo.
    static func validate(_ text: String) -> URL? {
        var trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        while trimmed.hasSuffix("/") { trimmed.removeLast() }
        guard let components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              let host = components.host?.lowercased(),
              !host.isEmpty,
              components.query == nil,
              components.fragment == nil,
              components.user == nil,
              components.password == nil
        else { return nil }
        let isLocal = host == "localhost" || host == "127.0.0.1" || host.hasSuffix(".local")
        guard scheme == "https" || (scheme == "http" && isLocal) else { return nil }
        return components.url
    }
}
