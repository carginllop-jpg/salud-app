import Foundation
import SwiftData

extension SchemaV1 {
    @Model
    final class WorkoutSession {
        @Attribute(.unique) var id: UUID
        var profileID: UUID
        var workoutTemplateID: UUID
        var date: Date
        var statusRaw: String
        var startedAt: Date?
        var finishedAt: Date?
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var serverRevision: Int?

        init(id: UUID, profileID: UUID, workoutTemplateID: UUID, now: Date) {
            self.id = id
            self.profileID = profileID
            self.workoutTemplateID = workoutTemplateID
            self.date = now
            self.statusRaw = SessionStatus.inProgress.rawValue
            self.startedAt = now
            self.finishedAt = nil
            self.createdAt = now
            self.updatedAt = now
            self.deletedAt = nil
            self.serverRevision = nil
        }

        var status: SessionStatus {
            get { SessionStatus(rawValue: statusRaw) ?? .inProgress }
            set { statusRaw = newValue.rawValue }
        }
    }

    @Model
    final class ExerciseLog {
        @Attribute(.unique) var id: UUID
        var profileID: UUID
        var sessionID: UUID
        var exerciseTemplateID: UUID
        var usedAlternative: Bool
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var serverRevision: Int?

        convenience init(profileID: UUID, sessionID: UUID, exerciseTemplateID: UUID, now: Date) {
            self.init(
                id: StableID.exerciseLog(sessionID: sessionID, exerciseTemplateID: exerciseTemplateID),
                profileID: profileID,
                sessionID: sessionID,
                exerciseTemplateID: exerciseTemplateID,
                now: now
            )
        }

        init(id: UUID, profileID: UUID, sessionID: UUID, exerciseTemplateID: UUID, now: Date) {
            self.id = id
            self.profileID = profileID
            self.sessionID = sessionID
            self.exerciseTemplateID = exerciseTemplateID
            self.usedAlternative = false
            self.createdAt = now
            self.updatedAt = now
            self.deletedAt = nil
            self.serverRevision = nil
        }
    }

    @Model
    final class SetLog {
        @Attribute(.unique) var id: UUID
        var profileID: UUID
        var sessionID: UUID
        var exerciseLogID: UUID
        var exerciseTemplateID: UUID
        var setNumber: Int
        var weightKg: Decimal?
        var reps: Int?
        var rir: Int?
        var completed: Bool
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var serverRevision: Int?

        convenience init(exerciseLog: ExerciseLog, setNumber: Int, now: Date) {
            self.init(
                id: StableID.setLog(exerciseLogID: exerciseLog.id, setNumber: setNumber),
                profileID: exerciseLog.profileID,
                sessionID: exerciseLog.sessionID,
                exerciseLogID: exerciseLog.id,
                exerciseTemplateID: exerciseLog.exerciseTemplateID,
                setNumber: setNumber,
                now: now
            )
        }

        init(
            id: UUID,
            profileID: UUID,
            sessionID: UUID,
            exerciseLogID: UUID,
            exerciseTemplateID: UUID,
            setNumber: Int,
            now: Date
        ) {
            self.id = id
            self.profileID = profileID
            self.sessionID = sessionID
            self.exerciseLogID = exerciseLogID
            self.exerciseTemplateID = exerciseTemplateID
            self.setNumber = setNumber
            self.weightKg = nil
            self.reps = nil
            self.rir = nil
            self.completed = false
            self.createdAt = now
            self.updatedAt = now
            self.deletedAt = nil
            self.serverRevision = nil
        }

        var hasData: Bool { weightKg != nil || reps != nil || rir != nil || completed }
    }
}
