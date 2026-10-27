import Foundation

protocol SyncAPI: Sendable {
    func createGroup(serverURL: URL, deviceName: String) async throws -> SyncCredentials
    func redeemPairingCode(serverURL: URL, code: String, deviceName: String) async throws -> SyncCredentials
    func createPairingCode(credentials: SyncCredentials) async throws -> PairingCode
    func listDevices(credentials: SyncCredentials) async throws -> [RemoteDevice]
    func revokeDevice(_ deviceID: UUID, credentials: SyncCredentials) async throws
    func push(_ mutations: [MutationRequest], credentials: SyncCredentials) async throws -> [PushResult]
    func pull(cursor: Int, limit: Int, credentials: SyncCredentials) async throws -> PullResponse
}

struct URLSessionSyncAPI: SyncAPI {
    let session: URLSession

    init(session: URLSession = URLSessionSyncAPI.makeSession()) {
        self.session = session
    }

    static func makeSession() -> URLSession {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        configuration.timeoutIntervalForResource = 60
        configuration.waitsForConnectivity = false
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        return URLSession(configuration: configuration)
    }

    func createGroup(serverURL: URL, deviceName: String) async throws -> SyncCredentials {
        let body = try JSONEncoder().encode(["deviceName": deviceName])
        let data = try await send("POST", serverURL: serverURL, path: "v1/groups", token: nil, body: body)
        let registration = try decode(DeviceRegistration.self, from: data)
        return SyncCredentials(
            serverURL: serverURL,
            groupID: registration.groupId,
            deviceID: registration.deviceId,
            token: registration.token
        )
    }

    func redeemPairingCode(serverURL: URL, code: String, deviceName: String) async throws -> SyncCredentials {
        let body = try JSONEncoder().encode(["code": code, "deviceName": deviceName])
        let data = try await send("POST", serverURL: serverURL, path: "v1/pairing-codes/redeem", token: nil, body: body)
        let registration = try decode(DeviceRegistration.self, from: data)
        return SyncCredentials(
            serverURL: serverURL,
            groupID: registration.groupId,
            deviceID: registration.deviceId,
            token: registration.token
        )
    }

    func createPairingCode(credentials: SyncCredentials) async throws -> PairingCode {
        let data = try await send(
            "POST",
            serverURL: credentials.serverURL,
            path: "v1/pairing-codes",
            token: credentials.token,
            body: Data("{}".utf8)
        )
        let response = try decode(PairingCodeResponse.self, from: data)
        guard let expiresAt = WireDate.date(response.expiresAt) else { throw SyncAPIError.invalidResponse }
        return PairingCode(code: response.code, expiresAt: expiresAt)
    }

    func listDevices(credentials: SyncCredentials) async throws -> [RemoteDevice] {
        let data = try await send("GET", serverURL: credentials.serverURL, path: "v1/devices", token: credentials.token)
        return try decode(DeviceListResponse.self, from: data).devices
    }

    func revokeDevice(_ deviceID: UUID, credentials: SyncCredentials) async throws {
        _ = try await send(
            "DELETE",
            serverURL: credentials.serverURL,
            path: "v1/devices/\(deviceID.uuidString.lowercased())",
            token: credentials.token
        )
    }

    func push(_ mutations: [MutationRequest], credentials: SyncCredentials) async throws -> [PushResult] {
        let body = try JSONEncoder().encode(PushRequest(mutations: mutations))
        let data = try await send(
            "POST",
            serverURL: credentials.serverURL,
            path: "v1/sync/push",
            token: credentials.token,
            body: body
        )
        return try decode(PushResponse.self, from: data).results
    }

    func pull(cursor: Int, limit: Int, credentials: SyncCredentials) async throws -> PullResponse {
        let data = try await send(
            "GET",
            serverURL: credentials.serverURL,
            path: "v1/sync/pull",
            query: [URLQueryItem(name: "cursor", value: String(cursor)), URLQueryItem(name: "limit", value: String(limit))],
            token: credentials.token
        )
        return try decode(PullResponse.self, from: data)
    }

    private func send(
        _ method: String,
        serverURL: URL,
        path: String,
        query: [URLQueryItem] = [],
        token: String?,
        body: Data? = nil
    ) async throws -> Data {
        var url = serverURL.appending(path: path)
        if !query.isEmpty {
            url.append(queryItems: query)
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError {
            throw SyncAPIError.from(error)
        }
        guard let http = response as? HTTPURLResponse else { throw SyncAPIError.invalidResponse }
        guard (200..<300).contains(http.statusCode) else {
            let envelope = try? JSONDecoder().decode(APIErrorEnvelope.self, from: data)
            let retryAfter = http.value(forHTTPHeaderField: "Retry-After").flatMap(TimeInterval.init)
            throw SyncAPIError.server(
                status: http.statusCode,
                code: envelope?.error.code ?? "http_\(http.statusCode)",
                retryAfter: retryAfter
            )
        }
        return data
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            throw SyncAPIError.invalidResponse
        }
    }
}
