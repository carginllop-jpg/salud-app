import Foundation

/// Valores de una serie tal como los introduce el usuario (ya validados y en kg).
struct SetEntry: Equatable, Sendable {
    var weightKg: Decimal?
    var reps: Int?
    var rir: Int?
    var completed: Bool

    static let empty = SetEntry(weightKg: nil, reps: nil, rir: nil, completed: false)
}

@MainActor
protocol SettingsRepository: AnyObject {
    func settings() throws -> AppSettings
    func selectProfile(_ id: UUID?) throws
    func updateSealEquivalent(_ kilograms: Decimal) throws
    func updateWeightUnit(_ unit: WeightUnit) throws
}

@MainActor
protocol ProfileRepository: AnyObject {
    func profiles() throws -> [UserProfile]
    func profile(id: UUID) throws -> UserProfile?
}

@MainActor
protocol TrainingRepository: AnyObject {
    func workoutTemplates(planKey: String) throws -> [WorkoutTemplate]
    func workoutTemplate(id: UUID) throws -> WorkoutTemplate?
    func exercises(workoutTemplateID: UUID) throws -> [ExerciseTemplate]
    func exerciseTemplate(id: UUID) throws -> ExerciseTemplate?
    func setTargets(exerciseTemplateID: UUID) throws -> [SetTarget]
    func planNotes(planKey: String, section: PlanNoteSection) throws -> [PlanNote]

    func suggestedWorkoutTemplateID(for profile: UserProfile) throws -> UUID?
    func lastCompletedSession(profileID: UUID) throws -> WorkoutSession?
    func lastCompletedSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession?
    func draftSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession?
    func openSession(profileID: UUID, workoutTemplateID: UUID) throws -> WorkoutSession
    func session(id: UUID) throws -> WorkoutSession?
    func completedSessions(profileID: UUID) throws -> [WorkoutSession]

    func exerciseLogs(sessionID: UUID) throws -> [ExerciseLog]
    func setLogs(sessionID: UUID) throws -> [SetLog]
    func saveSet(_ entry: SetEntry, setNumber: Int, exerciseTemplateID: UUID, in session: WorkoutSession) throws
    func setUsedAlternative(_ used: Bool, exerciseTemplateID: UUID, in session: WorkoutSession) throws
    /// Series de la sesión completada más reciente del mismo perfil y ejercicio, ordenadas por número.
    func previousSets(
        profileID: UUID,
        exerciseTemplateID: UUID,
        usedAlternative: Bool,
        excludingSessionID: UUID?
    ) throws -> [SetLog]
    func finish(_ session: WorkoutSession) throws
    func deleteSession(_ session: WorkoutSession) throws
}

@MainActor
protocol DietRepository: AnyObject {
    func meals(planKey: String) throws -> [DietMealTemplate]
    func categories(mealTemplateID: UUID) throws -> [FoodCategory]
    func options(categoryID: UUID) throws -> [FoodOption]
    func planNotes(planKey: String, section: PlanNoteSection) throws -> [PlanNote]
}

@MainActor
protocol MetricsRepository: AnyObject {
    func metrics(profileID: UUID) throws -> [BodyMetric]
    func metric(profileID: UUID, day: String) throws -> BodyMetric?
    @discardableResult
    func saveMetric(profileID: UUID, day: String, weightKg: Decimal, bodyFatPercent: Decimal?) throws -> BodyMetric
    func deleteMetric(_ metric: BodyMetric) throws
}

@MainActor
protocol ProgressRepository: AnyObject {
    func progressRecords(profileID: UUID, since: Date?) throws -> [ProgressSetRecord]
}
