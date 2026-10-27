import Foundation

// Formato de red de cada entidad sincronizada. Los opcionales se codifican como `null` explícito
// porque el servidor exige que todas las claves estén presentes.

struct WorkoutSessionPayload: Codable, Equatable, Sendable {
    var profileId: UUID
    var workoutTemplateId: UUID
    var date: String
    var status: String
    var startedAt: String?
    var finishedAt: String?
    var createdAt: String
    var updatedAt: String

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(profileId, forKey: .profileId)
        try container.encode(workoutTemplateId, forKey: .workoutTemplateId)
        try container.encode(date, forKey: .date)
        try container.encode(status, forKey: .status)
        try container.encode(startedAt, forKey: .startedAt)
        try container.encode(finishedAt, forKey: .finishedAt)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct ExerciseLogPayload: Codable, Equatable, Sendable {
    var sessionId: UUID
    var profileId: UUID
    var exerciseTemplateId: UUID
    var usedAlternative: Bool
    var createdAt: String
    var updatedAt: String
}

struct SetLogPayload: Codable, Equatable, Sendable {
    var exerciseLogId: UUID
    var sessionId: UUID
    var profileId: UUID
    var exerciseTemplateId: UUID
    var setNumber: Int
    var weightKg: String?
    var reps: Int?
    var rir: Int?
    var completed: Bool
    var createdAt: String
    var updatedAt: String

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(exerciseLogId, forKey: .exerciseLogId)
        try container.encode(sessionId, forKey: .sessionId)
        try container.encode(profileId, forKey: .profileId)
        try container.encode(exerciseTemplateId, forKey: .exerciseTemplateId)
        try container.encode(setNumber, forKey: .setNumber)
        try container.encode(weightKg, forKey: .weightKg)
        try container.encode(reps, forKey: .reps)
        try container.encode(rir, forKey: .rir)
        try container.encode(completed, forKey: .completed)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct BodyMetricPayload: Codable, Equatable, Sendable {
    var profileId: UUID
    var day: String
    var measuredAt: String
    var weightKg: String
    var bodyFatPercent: String?
    var createdAt: String
    var updatedAt: String

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(profileId, forKey: .profileId)
        try container.encode(day, forKey: .day)
        try container.encode(measuredAt, forKey: .measuredAt)
        try container.encode(weightKg, forKey: .weightKg)
        try container.encode(bodyFatPercent, forKey: .bodyFatPercent)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct PreferencesPayload: Codable, Equatable, Sendable {
    var sealEquivalentKg: String
    var updatedAt: String
}

enum SyncCodec {
    static func encode<T: Encodable>(_ value: T) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        return try encoder.encode(value)
    }

    static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        try JSONDecoder().decode(type, from: data)
    }
}

enum SyncPayloadError: Error, Equatable {
    case invalidDate(String)
    case invalidDecimal(String)
}

// MARK: - Modelo ↔ payload

extension WorkoutSession {
    func makePayload() -> WorkoutSessionPayload {
        WorkoutSessionPayload(
            profileId: profileID,
            workoutTemplateId: workoutTemplateID,
            date: WireDate.string(date),
            status: statusRaw,
            startedAt: startedAt.map(WireDate.string),
            finishedAt: finishedAt.map(WireDate.string),
            createdAt: WireDate.string(createdAt),
            updatedAt: WireDate.string(updatedAt)
        )
    }

    /// Se parsea todo antes de asignar para no dejar el modelo a medias si un campo es inválido.
    func apply(_ payload: WorkoutSessionPayload) throws {
        let parsedDate = try parseDate(payload.date)
        let parsedStartedAt = try payload.startedAt.map(parseDate)
        let parsedFinishedAt = try payload.finishedAt.map(parseDate)
        let parsedCreatedAt = try parseDate(payload.createdAt)
        let parsedUpdatedAt = try parseDate(payload.updatedAt)
        profileID = payload.profileId
        workoutTemplateID = payload.workoutTemplateId
        date = parsedDate
        status = SessionStatus(rawValue: payload.status) ?? .inProgress
        startedAt = parsedStartedAt
        finishedAt = parsedFinishedAt
        createdAt = parsedCreatedAt
        updatedAt = parsedUpdatedAt
    }
}

extension ExerciseLog {
    func makePayload() -> ExerciseLogPayload {
        ExerciseLogPayload(
            sessionId: sessionID,
            profileId: profileID,
            exerciseTemplateId: exerciseTemplateID,
            usedAlternative: usedAlternative,
            createdAt: WireDate.string(createdAt),
            updatedAt: WireDate.string(updatedAt)
        )
    }

    func apply(_ payload: ExerciseLogPayload) throws {
        let parsedCreatedAt = try parseDate(payload.createdAt)
        let parsedUpdatedAt = try parseDate(payload.updatedAt)
        sessionID = payload.sessionId
        profileID = payload.profileId
        exerciseTemplateID = payload.exerciseTemplateId
        usedAlternative = payload.usedAlternative
        createdAt = parsedCreatedAt
        updatedAt = parsedUpdatedAt
    }
}

extension SetLog {
    func makePayload() -> SetLogPayload {
        SetLogPayload(
            exerciseLogId: exerciseLogID,
            sessionId: sessionID,
            profileId: profileID,
            exerciseTemplateId: exerciseTemplateID,
            setNumber: setNumber,
            weightKg: weightKg.map(WireDecimal.string),
            reps: reps,
            rir: rir,
            completed: completed,
            createdAt: WireDate.string(createdAt),
            updatedAt: WireDate.string(updatedAt)
        )
    }

    func apply(_ payload: SetLogPayload) throws {
        let parsedWeight = try payload.weightKg.map(parseDecimal)
        let parsedCreatedAt = try parseDate(payload.createdAt)
        let parsedUpdatedAt = try parseDate(payload.updatedAt)
        exerciseLogID = payload.exerciseLogId
        sessionID = payload.sessionId
        profileID = payload.profileId
        exerciseTemplateID = payload.exerciseTemplateId
        setNumber = payload.setNumber
        weightKg = parsedWeight
        reps = payload.reps
        rir = payload.rir
        completed = payload.completed
        createdAt = parsedCreatedAt
        updatedAt = parsedUpdatedAt
    }
}

extension BodyMetric {
    func makePayload() -> BodyMetricPayload {
        BodyMetricPayload(
            profileId: profileID,
            day: day,
            measuredAt: WireDate.string(measuredAt),
            weightKg: WireDecimal.string(weightKg),
            bodyFatPercent: bodyFatPercent.map(WireDecimal.string),
            createdAt: WireDate.string(createdAt),
            updatedAt: WireDate.string(updatedAt)
        )
    }

    func apply(_ payload: BodyMetricPayload) throws {
        let parsedMeasuredAt = try parseDate(payload.measuredAt)
        let parsedWeight = try parseDecimal(payload.weightKg)
        let parsedFat = try payload.bodyFatPercent.map(parseDecimal)
        let parsedCreatedAt = try parseDate(payload.createdAt)
        let parsedUpdatedAt = try parseDate(payload.updatedAt)
        profileID = payload.profileId
        day = payload.day
        measuredAt = parsedMeasuredAt
        weightKg = parsedWeight
        bodyFatPercent = parsedFat
        createdAt = parsedCreatedAt
        updatedAt = parsedUpdatedAt
    }
}

extension AppSettings {
    func makePreferencesPayload() -> PreferencesPayload {
        PreferencesPayload(
            sealEquivalentKg: WireDecimal.string(sealEquivalentKg),
            updatedAt: WireDate.string(preferencesUpdatedAt)
        )
    }

    func apply(_ payload: PreferencesPayload) throws {
        let parsedSeal = try parseDecimal(payload.sealEquivalentKg)
        let parsedUpdatedAt = try parseDate(payload.updatedAt)
        sealEquivalentKg = parsedSeal
        preferencesUpdatedAt = parsedUpdatedAt
    }
}

private func parseDate(_ string: String) throws -> Date {
    guard let date = WireDate.date(string) else { throw SyncPayloadError.invalidDate(string) }
    return date
}

private func parseDecimal(_ string: String) throws -> Decimal {
    guard let value = WireDecimal.decimal(string) else { throw SyncPayloadError.invalidDecimal(string) }
    return value
}
