import Foundation
import SwiftData

@MainActor
final class SwiftDataTrainingRepository: SwiftDataRepositoryBase, TrainingRepository {
    private static let completedRaw = SessionStatus.completed.rawValue
    private static let inProgressRaw = SessionStatus.inProgress.rawValue

    // MARK: Plantillas

    func workoutTemplates(planKey: String) throws -> [WorkoutTemplate] {
        try context.fetch(FetchDescriptor<WorkoutTemplate>(
            predicate: #Predicate { $0.planKey == planKey && $0.isArchived == false },
            sortBy: [SortDescriptor(\WorkoutTemplate.dayIndex)]
        ))
    }

    func workoutTemplate(id: UUID) throws -> WorkoutTemplate? {
        try first(FetchDescriptor<WorkoutTemplate>(predicate: #Predicate { $0.id == id }))
    }

    func exercises(workoutTemplateID: UUID) throws -> [ExerciseTemplate] {
        try context.fetch(FetchDescriptor<ExerciseTemplate>(
            predicate: #Predicate { $0.workoutTemplateID == workoutTemplateID && $0.isArchived == false },
            sortBy: [SortDescriptor(\ExerciseTemplate.sortOrder)]
        ))
    }

    func exerciseTemplate(id: UUID) throws -> ExerciseTemplate? {
        try first(FetchDescriptor<ExerciseTemplate>(predicate: #Predicate { $0.id == id }))
    }

    func setTargets(exerciseTemplateID: UUID) throws -> [SetTarget] {
        try context.fetch(FetchDescriptor<SetTarget>(
            predicate: #Predicate { $0.exerciseTemplateID == exerciseTemplateID && $0.isArchived == false },
            sortBy: [SortDescriptor(\SetTarget.setNumber)]
        ))
    }

    func planNotes(planKey: String, section: PlanNoteSection) throws -> [PlanNote] {
        try fetchPlanNotes(planKey: planKey, section: section)
    }

    // MARK: Sesiones

    func suggestedWorkoutTemplateID(for profile: UserProfile) throws -> UUID? {
        let candidates = try workoutTemplates(planKey: profile.trainingPlanKey)
            .map { WorkoutRecommender.Candidate(id: $0.id, dayIndex: $0.dayIndex) }
        let last = try lastCompletedSession(profileID: profile.id)
        return WorkoutRecommender.suggestedTemplateID(templates: candidates, lastCompletedTemplateID: last?.workoutTemplateID)
    }

    func lastCompletedSession(profileID: UUID) throws -> WorkoutSession? {
        let completed = Self.completedRaw
        return try first(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate { $0.profileID == profileID && $0.statusRaw == completed && $0.deletedAt == nil },
            sortBy: [SortDescriptor(\WorkoutSession.finishedAt, order: .reverse)]
        ))
    }

    func lastCompletedSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession? {
        let completed = Self.completedRaw
        return try first(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate {
                $0.profileID == profileID && $0.workoutTemplateID == workoutTemplateID
                    && $0.statusRaw == completed && $0.deletedAt == nil
            },
            sortBy: [SortDescriptor(\WorkoutSession.finishedAt, order: .reverse)]
        ))
    }

    func draftSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession? {
        let inProgress = Self.inProgressRaw
        return try first(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate {
                $0.profileID == profileID && $0.workoutTemplateID == workoutTemplateID
                    && $0.statusRaw == inProgress && $0.deletedAt == nil
            },
            sortBy: [SortDescriptor(\WorkoutSession.updatedAt, order: .reverse)]
        ))
    }

    func openSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession {
        let now = clock()
        if let draft = try draftSession(profileID: profileID, workoutTemplateID: workoutTemplateID) {
            if try setLogs(sessionID: draft.id).allSatisfy({ !$0.hasData }) {
                draft.date = now
                draft.startedAt = now
                draft.updatedAt = now
                try OutboxWriter.record(draft, in: context, now: now)
                try commit()
            }
            return draft
        }
        let session = insert(WorkoutSession(
            id: UUID(),
            profileID: profileID,
            workoutTemplateID: workoutTemplateID,
            now: now
        ))
        try OutboxWriter.record(session, in: context, now: now)
        try commit()
        return session
    }

    func session(id: UUID) throws -> WorkoutSession? {
        try first(FetchDescriptor<WorkoutSession>(predicate: #Predicate { $0.id == id && $0.deletedAt == nil }))
    }

    func completedSessions(profileID: UUID) throws -> [WorkoutSession] {
        let completed = Self.completedRaw
        return try context.fetch(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate { $0.profileID == profileID && $0.statusRaw == completed && $0.deletedAt == nil },
            sortBy: [SortDescriptor(\WorkoutSession.finishedAt, order: .reverse)]
        ))
    }

    // MARK: Registros

    func exerciseLogs(sessionID: UUID) throws -> [ExerciseLog] {
        try context.fetch(FetchDescriptor<ExerciseLog>(
            predicate: #Predicate { $0.sessionID == sessionID && $0.deletedAt == nil }
        ))
    }

    func setLogs(sessionID: UUID) throws -> [SetLog] {
        try context.fetch(FetchDescriptor<SetLog>(
            predicate: #Predicate { $0.sessionID == sessionID && $0.deletedAt == nil },
            sortBy: [SortDescriptor(\SetLog.setNumber)]
        ))
    }

    func saveSet(_ entry: SetEntry, setNumber: Int, exerciseTemplateID: UUID, in session: WorkoutSession) throws {
        try Validator.liftedWeight(entry.weightKg)
        try Validator.reps(entry.reps)
        try Validator.rir(entry.rir)
        let now = clock()
        let log = try ensureExerciseLog(session: session, exerciseTemplateID: exerciseTemplateID, now: now)
        let setID = StableID.setLog(exerciseLogID: log.id, setNumber: setNumber)
        let set = try first(FetchDescriptor<SetLog>(predicate: #Predicate { $0.id == setID }))
            ?? insert(SetLog(exerciseLog: log, setNumber: setNumber, now: now))
        let unchanged = set.deletedAt == nil && set.weightKg == entry.weightKg && set.reps == entry.reps
            && set.rir == entry.rir && set.completed == entry.completed
        guard !unchanged || context.hasChanges else { return }
        set.weightKg = entry.weightKg
        set.reps = entry.reps
        set.rir = entry.rir
        set.completed = entry.completed
        set.deletedAt = nil
        set.updatedAt = now
        try OutboxWriter.record(set, in: context, now: now)
        try commit()
    }

    func setUsedAlternative(_ used: Bool, exerciseTemplateID: UUID, in session: WorkoutSession) throws {
        let now = clock()
        let log = try ensureExerciseLog(session: session, exerciseTemplateID: exerciseTemplateID, now: now)
        guard log.usedAlternative != used || context.hasChanges else { return }
        log.usedAlternative = used
        log.updatedAt = now
        try OutboxWriter.record(log, in: context, now: now)
        try commit()
    }

    func previousSets(
        profileID: UUID,
        exerciseTemplateID: UUID,
        usedAlternative: Bool,
        excludingSessionID: UUID?
    ) throws -> [SetLog] {
        let logs = try context.fetch(FetchDescriptor<ExerciseLog>(
            predicate: #Predicate {
                $0.profileID == profileID && $0.exerciseTemplateID == exerciseTemplateID
                    && $0.usedAlternative == usedAlternative && $0.deletedAt == nil
            }
        ))
        let sessionIDs = logs.map(\.sessionID).filter { $0 != excludingSessionID }
        guard !sessionIDs.isEmpty else { return [] }
        let completed = Self.completedRaw
        let sessions = try context.fetch(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate {
                sessionIDs.contains($0.id) && $0.profileID == profileID
                    && $0.statusRaw == completed && $0.deletedAt == nil
            },
            sortBy: [SortDescriptor(\WorkoutSession.finishedAt, order: .reverse)]
        ))
        let logBySession = Dictionary(logs.map { ($0.sessionID, $0) }, uniquingKeysWith: { first, _ in first })
        for session in sessions {
            guard let logID = logBySession[session.id]?.id else { continue }
            let sets = try context.fetch(FetchDescriptor<SetLog>(
                predicate: #Predicate { $0.exerciseLogID == logID && $0.deletedAt == nil },
                sortBy: [SortDescriptor(\SetLog.setNumber)]
            )).filter { $0.weightKg != nil || $0.reps != nil }
            if !sets.isEmpty { return sets }
        }
        return []
    }

    func finish(_ session: WorkoutSession) throws {
        let completedSets = try setLogs(sessionID: session.id).filter(\.completed)
        guard !completedSets.isEmpty else { throw ValidationError.noCompletedSets }
        if let incomplete = completedSets.first(where: { $0.weightKg == nil || $0.reps == nil }) {
            let name = try exerciseTemplate(id: incomplete.exerciseTemplateID)?.name ?? ""
            throw ValidationError.incompleteCompletedSet(exercise: name, setNumber: incomplete.setNumber)
        }
        let now = clock()
        if session.status != .completed {
            session.status = .completed
            session.finishedAt = now
        }
        session.updatedAt = now
        try OutboxWriter.record(session, in: context, now: now)
        try commit()
    }

    func deleteSession(_ session: WorkoutSession) throws {
        let now = clock()
        let sessionID = session.id
        for set in try setLogs(sessionID: sessionID) {
            set.deletedAt = now
            set.updatedAt = now
            try OutboxWriter.record(set, in: context, now: now)
        }
        for log in try exerciseLogs(sessionID: sessionID) {
            log.deletedAt = now
            log.updatedAt = now
            try OutboxWriter.record(log, in: context, now: now)
        }
        session.deletedAt = now
        session.updatedAt = now
        try OutboxWriter.record(session, in: context, now: now)
        try commit()
    }

    private func ensureExerciseLog(session: WorkoutSession, exerciseTemplateID: UUID, now: Date) throws -> ExerciseLog {
        let logID = StableID.exerciseLog(sessionID: session.id, exerciseTemplateID: exerciseTemplateID)
        if let existing = try first(FetchDescriptor<ExerciseLog>(predicate: #Predicate { $0.id == logID })) {
            if existing.deletedAt != nil {
                existing.deletedAt = nil
                existing.updatedAt = now
                try OutboxWriter.record(existing, in: context, now: now)
            }
            return existing
        }
        let log = insert(ExerciseLog(
            profileID: session.profileID,
            sessionID: session.id,
            exerciseTemplateID: exerciseTemplateID,
            now: now
        ))
        try OutboxWriter.record(log, in: context, now: now)
        return log
    }
}
