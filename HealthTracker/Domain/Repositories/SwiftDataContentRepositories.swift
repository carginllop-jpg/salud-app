import Foundation
import SwiftData

@MainActor
final class SwiftDataDietRepository: SwiftDataRepositoryBase, DietRepository {
    func meals(planKey: String) throws -> [DietMealTemplate] {
        try context.fetch(FetchDescriptor<DietMealTemplate>(
            predicate: #Predicate { $0.planKey == planKey && $0.isArchived == false },
            sortBy: [SortDescriptor(\DietMealTemplate.sortOrder)]
        ))
    }

    func categories(mealTemplateID: UUID) throws -> [FoodCategory] {
        try context.fetch(FetchDescriptor<FoodCategory>(
            predicate: #Predicate { $0.mealTemplateID == mealTemplateID && $0.isArchived == false },
            sortBy: [SortDescriptor(\FoodCategory.sortOrder)]
        ))
    }

    func options(categoryID: UUID) throws -> [FoodOption] {
        try context.fetch(FetchDescriptor<FoodOption>(
            predicate: #Predicate { $0.categoryID == categoryID && $0.isArchived == false },
            sortBy: [SortDescriptor(\FoodOption.alternativeIndex), SortDescriptor(\FoodOption.componentIndex)]
        ))
    }

    func planNotes(planKey: String, section: PlanNoteSection) throws -> [PlanNote] {
        try fetchPlanNotes(planKey: planKey, section: section)
    }
}

@MainActor
final class SwiftDataMetricsRepository: SwiftDataRepositoryBase, MetricsRepository {
    func metrics(profileID: UUID) throws -> [BodyMetric] {
        try context.fetch(FetchDescriptor<BodyMetric>(
            predicate: #Predicate { $0.profileID == profileID && $0.deletedAt == nil },
            sortBy: [SortDescriptor(\BodyMetric.day)]
        ))
    }

    func metric(profileID: UUID, day: String) throws -> BodyMetric? {
        let id = StableID.bodyMetric(profileID: profileID, day: day)
        return try first(FetchDescriptor<BodyMetric>(predicate: #Predicate { $0.id == id && $0.deletedAt == nil }))
    }

    @discardableResult
    func saveMetric(profileID: UUID, day: String, weightKg: Decimal, bodyFatPercent: Decimal?) throws -> BodyMetric {
        try Validator.bodyWeight(weightKg)
        try Validator.bodyFat(bodyFatPercent)
        let now = clock()
        let id = StableID.bodyMetric(profileID: profileID, day: day)
        let metric: BodyMetric
        if let existing = try first(FetchDescriptor<BodyMetric>(predicate: #Predicate { $0.id == id })) {
            existing.weightKg = weightKg
            existing.bodyFatPercent = bodyFatPercent
            existing.deletedAt = nil
            existing.updatedAt = now
            metric = existing
        } else {
            metric = insert(BodyMetric(
                profileID: profileID,
                day: day,
                measuredAt: now,
                weightKg: weightKg,
                bodyFatPercent: bodyFatPercent,
                now: now
            ))
        }
        try OutboxWriter.record(metric, in: context, now: now)
        try commit()
        return metric
    }

    func deleteMetric(_ metric: BodyMetric) throws {
        let now = clock()
        metric.deletedAt = now
        metric.updatedAt = now
        try OutboxWriter.record(metric, in: context, now: now)
        try commit()
    }
}

@MainActor
final class SwiftDataProgressRepository: SwiftDataRepositoryBase, ProgressRepository {
    func progressRecords(profileID: UUID, since: Date?) throws -> [ProgressSetRecord] {
        let completed = SessionStatus.completed.rawValue
        let start = since ?? Date.distantPast
        let sessions = try context.fetch(FetchDescriptor<WorkoutSession>(
            predicate: #Predicate {
                $0.profileID == profileID && $0.statusRaw == completed && $0.deletedAt == nil && $0.date >= start
            }
        ))
        guard !sessions.isEmpty else { return [] }
        let sessionIDs = sessions.map(\.id)
        let sessionByID = Dictionary(sessions.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })

        let logs = try context.fetch(FetchDescriptor<ExerciseLog>(
            predicate: #Predicate { sessionIDs.contains($0.sessionID) && $0.deletedAt == nil }
        ))
        let alternativeByLog = Dictionary(logs.map { ($0.id, $0.usedAlternative) }, uniquingKeysWith: { first, _ in first })

        let sets = try context.fetch(FetchDescriptor<SetLog>(
            predicate: #Predicate { sessionIDs.contains($0.sessionID) && $0.deletedAt == nil && $0.completed == true }
        ))
        let templateIDs = Array(Set(sets.map(\.exerciseTemplateID)))
        let templates = try context.fetch(FetchDescriptor<ExerciseTemplate>(
            predicate: #Predicate { templateIDs.contains($0.id) }
        ))
        let templateByID = Dictionary(templates.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let restPauseRaw = SetType.restPause.rawValue
        let restPauseTargets = try context.fetch(FetchDescriptor<SetTarget>(
            predicate: #Predicate { templateIDs.contains($0.exerciseTemplateID) && $0.setTypeRaw == restPauseRaw }
        ))
        let restPauseKeys = Set(restPauseTargets.map { RestPauseKey(exerciseTemplateID: $0.exerciseTemplateID, setNumber: $0.setNumber) })

        return sets.compactMap { set -> ProgressSetRecord? in
            guard let weight = set.weightKg,
                  let reps = set.reps,
                  let session = sessionByID[set.sessionID],
                  let template = templateByID[set.exerciseTemplateID]
            else { return nil }
            return ProgressSetRecord(
                sessionID: session.id,
                sessionDate: session.date,
                movementKey: template.movementKey,
                exerciseName: template.name,
                muscleGroup: template.muscleGroup,
                weightKg: weight,
                reps: reps,
                isRestPause: restPauseKeys.contains(RestPauseKey(exerciseTemplateID: set.exerciseTemplateID, setNumber: set.setNumber)),
                usedAlternative: alternativeByLog[set.exerciseLogID] ?? false
            )
        }
    }

    private struct RestPauseKey: Hashable {
        let exerciseTemplateID: UUID
        let setNumber: Int
    }
}
