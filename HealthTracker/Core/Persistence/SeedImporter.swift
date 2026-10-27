import Foundation
import SwiftData

struct SeedImportResult: Equatable, Sendable {
    var importedTrainingVersion: Int?
    var importedDietVersion: Int?
}

/// Carga las plantillas versionadas en SwiftData. Es idempotente: los UUID salen de claves estables,
/// así que reimportar actualiza en lugar de duplicar, y lo que desaparece de una versión nueva se
/// archiva (nunca se borra) para no romper el histórico del usuario.
@MainActor
struct SeedImporter {
    let context: ModelContext
    let trainingSeed: TrainingSeed
    let dietSeed: DietSeed

    init(context: ModelContext, trainingSeed: TrainingSeed, dietSeed: DietSeed) {
        self.context = context
        self.trainingSeed = trainingSeed
        self.dietSeed = dietSeed
    }

    init(context: ModelContext, bundle: Bundle = .main) throws {
        self.init(
            context: context,
            trainingSeed: try SeedLoader.loadTraining(bundle: bundle),
            dietSeed: try SeedLoader.loadDiet(bundle: bundle)
        )
    }

    @discardableResult
    func importIfNeeded(force: Bool = false, now: Date = Date()) throws -> SeedImportResult {
        let settings = try ensureSettings(now: now)
        try ensureProfiles(now: now)
        var result = SeedImportResult()

        if force || settings.trainingSeedVersion < trainingSeed.seedVersion {
            try importTraining()
            settings.trainingSeedVersion = trainingSeed.seedVersion
            result.importedTrainingVersion = trainingSeed.seedVersion
        }
        if force || settings.dietSeedVersion < dietSeed.seedVersion {
            try importDiet()
            settings.dietSeedVersion = dietSeed.seedVersion
            result.importedDietVersion = dietSeed.seedVersion
        }
        if context.hasChanges {
            try context.save()
        }
        return result
    }

    // MARK: Ajustes y perfiles

    private func ensureSettings(now: Date) throws -> AppSettings {
        let id = StableID.deviceSettings
        var descriptor = FetchDescriptor<AppSettings>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        if let existing = try context.fetch(descriptor).first { return existing }
        let settings = AppSettings(id: id, now: now)
        context.insert(settings)
        return settings
    }

    private func ensureProfiles(now: Date) throws {
        let existing = Dictionary(
            uniqueKeysWithValues: try context.fetch(FetchDescriptor<UserProfile>()).map { ($0.id, $0) }
        )
        for entry in ProfileCatalog.entries {
            let id = StableID.profile(entry.key)
            if let profile = existing[id] {
                if profile.trainingPlanKey.isEmpty { profile.trainingPlanKey = trainingSeed.planKey }
                if profile.dietPlanKey.isEmpty { profile.dietPlanKey = dietSeed.planKey }
                continue
            }
            context.insert(UserProfile(
                id: id,
                key: entry.key,
                name: entry.name,
                emoji: entry.emoji,
                sortOrder: entry.sortOrder,
                trainingPlanKey: trainingSeed.planKey,
                dietPlanKey: dietSeed.planKey,
                now: now
            ))
        }
    }

    // MARK: Entrenamiento

    private func importTraining() throws {
        let planKey = trainingSeed.planKey
        let workouts = try existing(WorkoutTemplate.self, id: \.id, plan: \.planKey, planKey: planKey)
        let exercises = try existing(ExerciseTemplate.self, id: \.id, plan: \.planKey, planKey: planKey)
        let targets = try existing(SetTarget.self, id: \.id, plan: \.planKey, planKey: planKey)
        let notes = try existing(PlanNote.self, id: \.id, plan: \.planKey, planKey: planKey)
        var seenWorkouts = Set<UUID>()
        var seenExercises = Set<UUID>()
        var seenTargets = Set<UUID>()
        var seenNotes = Set<UUID>()

        for workoutSeed in trainingSeed.workouts {
            let workoutID = StableID.workoutTemplate(workoutSeed.key)
            seenWorkouts.insert(workoutID)
            let workout = workouts[workoutID] ?? insert(WorkoutTemplate(
                id: workoutID,
                key: workoutSeed.key,
                planKey: planKey,
                dayIndex: workoutSeed.dayIndex,
                name: workoutSeed.name,
                notes: workoutSeed.notes,
                seedVersion: trainingSeed.seedVersion
            ))
            workout.dayIndex = workoutSeed.dayIndex
            workout.name = workoutSeed.name
            workout.notes = workoutSeed.notes
            workout.seedVersion = trainingSeed.seedVersion
            workout.isArchived = false

            for (exerciseIndex, exerciseSeed) in workoutSeed.exercises.enumerated() {
                guard let muscleGroup = MuscleGroup(rawValue: exerciseSeed.muscleGroup) else {
                    throw SeedLoadingError.invalidValue("muscleGroup \(exerciseSeed.muscleGroup)")
                }
                let method: IntensityMethod? = try exerciseSeed.intensityMethod.map { raw in
                    guard let parsed = IntensityMethod(rawValue: raw) else {
                        throw SeedLoadingError.invalidValue("intensityMethod \(raw)")
                    }
                    return parsed
                }
                let exerciseID = StableID.exerciseTemplate(exerciseSeed.key)
                seenExercises.insert(exerciseID)
                let exercise = exercises[exerciseID] ?? insert(ExerciseTemplate(
                    id: exerciseID,
                    key: exerciseSeed.key,
                    movementKey: exerciseSeed.movementKey,
                    planKey: planKey,
                    workoutTemplateID: workoutID,
                    name: exerciseSeed.name,
                    muscleGroup: muscleGroup,
                    sortOrder: exerciseIndex,
                    notes: exerciseSeed.notes,
                    painAlternative: exerciseSeed.painAlternative,
                    intensityMethod: method
                ))
                exercise.movementKey = exerciseSeed.movementKey
                exercise.workoutTemplateID = workoutID
                exercise.name = exerciseSeed.name
                exercise.muscleGroupRaw = muscleGroup.rawValue
                exercise.sortOrder = exerciseIndex
                exercise.notes = exerciseSeed.notes
                exercise.painAlternative = exerciseSeed.painAlternative
                exercise.intensityMethodRaw = method?.rawValue
                exercise.isArchived = false

                var setNumber = 0
                for group in exerciseSeed.sets {
                    guard let setType = SetType(rawValue: group.type ?? SetType.straight.rawValue) else {
                        throw SeedLoadingError.invalidValue("set type \(group.type ?? "")")
                    }
                    for _ in 0..<group.count {
                        setNumber += 1
                        let targetID = StableID.setTarget(exerciseKey: exerciseSeed.key, setNumber: setNumber)
                        seenTargets.insert(targetID)
                        let target = targets[targetID] ?? insert(SetTarget(
                            id: targetID,
                            exerciseTemplateID: exerciseID,
                            planKey: planKey,
                            setNumber: setNumber,
                            repsMin: group.repsMin,
                            repsMax: group.repsMax,
                            setType: setType,
                            targetRIR: group.targetRIR,
                            notes: nil
                        ))
                        target.exerciseTemplateID = exerciseID
                        target.setNumber = setNumber
                        target.repsMin = group.repsMin
                        target.repsMax = group.repsMax
                        target.setTypeRaw = setType.rawValue
                        target.targetRIR = group.targetRIR
                        target.isArchived = false
                    }
                }
            }
        }

        var noteOrder = 0
        func upsertNote(_ key: String, _ section: PlanNoteSection, title: String, value: String?, body: String?) {
            let id = StableID.planNote(planKey: planKey, key: key)
            seenNotes.insert(id)
            noteOrder += 1
            let note = notes[id] ?? insert(PlanNote(
                id: id,
                key: key,
                planKey: planKey,
                section: section,
                title: title,
                value: value,
                body: body,
                grams: nil,
                gramsPerTablespoon: nil,
                gramsPerTeaspoon: nil,
                sortOrder: noteOrder
            ))
            note.sectionRaw = section.rawValue
            note.title = title
            note.value = value
            note.body = body
            note.sortOrder = noteOrder
            note.isArchived = false
        }
        for rule in trainingSeed.generalRules {
            upsertNote(rule.key, .trainingRule, title: rule.title, value: rule.value, body: rule.body)
        }
        for method in trainingSeed.methods {
            upsertNote(method.key, .trainingMethod, title: method.title, value: nil, body: method.steps.joined(separator: "\n"))
        }
        for activity in trainingSeed.activity {
            upsertNote(activity.key, .activity, title: activity.title, value: activity.value, body: activity.note ?? activity.body)
        }
        for day in trainingSeed.weeklySchedule {
            upsertNote(day.key, .weeklySchedule, title: day.title, value: day.value, body: day.body)
        }

        archive(workouts, keeping: seenWorkouts) { $0.isArchived = true }
        archive(exercises, keeping: seenExercises) { $0.isArchived = true }
        archive(targets, keeping: seenTargets) { $0.isArchived = true }
        archive(notes, keeping: seenNotes) { $0.isArchived = true }
    }

    // MARK: Dieta

    private func importDiet() throws {
        let planKey = dietSeed.planKey
        let meals = try existing(DietMealTemplate.self, id: \.id, plan: \.planKey, planKey: planKey)
        let categories = try existing(FoodCategory.self, id: \.id, plan: \.planKey, planKey: planKey)
        let options = try existing(FoodOption.self, id: \.id, plan: \.planKey, planKey: planKey)
        let notes = try existing(PlanNote.self, id: \.id, plan: \.planKey, planKey: planKey)
        var seenMeals = Set<UUID>()
        var seenCategories = Set<UUID>()
        var seenOptions = Set<UUID>()
        var seenNotes = Set<UUID>()

        for (mealIndex, mealSeed) in dietSeed.meals.enumerated() {
            guard let mealType = MealType(rawValue: mealSeed.mealType) else {
                throw SeedLoadingError.invalidValue("mealType \(mealSeed.mealType)")
            }
            let mealID = StableID.meal(mealSeed.key)
            seenMeals.insert(mealID)
            let meal = meals[mealID] ?? insert(DietMealTemplate(
                id: mealID,
                key: mealSeed.key,
                planKey: planKey,
                mealType: mealType,
                name: mealSeed.name,
                sourceLabel: mealSeed.sourceLabel,
                sortOrder: mealIndex
            ))
            meal.mealTypeRaw = mealType.rawValue
            meal.name = mealSeed.name
            meal.sourceLabel = mealSeed.sourceLabel
            meal.sortOrder = mealIndex
            meal.isArchived = false

            for (categoryIndex, categorySeed) in mealSeed.categories.enumerated() {
                guard let kind = FoodCategoryKind(rawValue: categorySeed.kind) else {
                    throw SeedLoadingError.invalidValue("kind \(categorySeed.kind)")
                }
                let categoryID = StableID.foodCategory(categorySeed.key)
                seenCategories.insert(categoryID)
                let category = categories[categoryID] ?? insert(FoodCategory(
                    id: categoryID,
                    key: categorySeed.key,
                    planKey: planKey,
                    mealTemplateID: mealID,
                    kind: kind,
                    sortOrder: categoryIndex
                ))
                category.mealTemplateID = mealID
                category.kindRaw = kind.rawValue
                category.sortOrder = categoryIndex
                category.isArchived = false

                for (alternativeIndex, alternative) in categorySeed.alternatives.enumerated() {
                    for (componentIndex, food) in alternative.enumerated() {
                        let optionID = StableID.foodOption(
                            categoryKey: categorySeed.key,
                            alternative: alternativeIndex,
                            component: componentIndex
                        )
                        seenOptions.insert(optionID)
                        let option = options[optionID] ?? insert(FoodOption(
                            id: optionID,
                            planKey: planKey,
                            categoryID: categoryID,
                            alternativeIndex: alternativeIndex,
                            componentIndex: componentIndex,
                            food: food.food,
                            grams: food.grams,
                            quantityText: food.quantityText,
                            condition: food.condition,
                            note: food.note,
                            gramsPerTablespoon: food.gramsPerTablespoon,
                            gramsPerTeaspoon: food.gramsPerTeaspoon
                        ))
                        option.categoryID = categoryID
                        option.alternativeIndex = alternativeIndex
                        option.componentIndex = componentIndex
                        option.food = food.food
                        option.grams = food.grams
                        option.quantityText = food.quantityText
                        option.condition = food.condition
                        option.note = food.note
                        option.gramsPerTablespoon = food.gramsPerTablespoon
                        option.gramsPerTeaspoon = food.gramsPerTeaspoon
                        option.isApproximate = food.gramsPerTablespoon != nil || food.gramsPerTeaspoon != nil
                        option.isArchived = false
                    }
                }
            }
        }

        var allNotes = [DietSeed.Note(
            key: "disclaimer",
            section: PlanNoteSection.disclaimer.rawValue,
            title: dietSeed.disclaimer,
            value: nil,
            body: nil,
            grams: nil,
            gramsPerTablespoon: nil,
            gramsPerTeaspoon: nil
        )]
        allNotes.append(contentsOf: dietSeed.notes)
        for (index, noteSeed) in allNotes.enumerated() {
            guard let section = PlanNoteSection(rawValue: noteSeed.section) else {
                throw SeedLoadingError.invalidValue("section \(noteSeed.section)")
            }
            let id = StableID.planNote(planKey: planKey, key: noteSeed.key)
            seenNotes.insert(id)
            let note = notes[id] ?? insert(PlanNote(
                id: id,
                key: noteSeed.key,
                planKey: planKey,
                section: section,
                title: noteSeed.title,
                value: noteSeed.value,
                body: noteSeed.body,
                grams: noteSeed.grams,
                gramsPerTablespoon: noteSeed.gramsPerTablespoon,
                gramsPerTeaspoon: noteSeed.gramsPerTeaspoon,
                sortOrder: index
            ))
            note.sectionRaw = section.rawValue
            note.title = noteSeed.title
            note.value = noteSeed.value
            note.body = noteSeed.body
            note.grams = noteSeed.grams
            note.gramsPerTablespoon = noteSeed.gramsPerTablespoon
            note.gramsPerTeaspoon = noteSeed.gramsPerTeaspoon
            note.sortOrder = index
            note.isArchived = false
        }

        archive(meals, keeping: seenMeals) { $0.isArchived = true }
        archive(categories, keeping: seenCategories) { $0.isArchived = true }
        archive(options, keeping: seenOptions) { $0.isArchived = true }
        archive(notes, keeping: seenNotes) { $0.isArchived = true }
    }

    // MARK: Auxiliares

    private func existing<Model: PersistentModel>(
        _ type: Model.Type,
        id: KeyPath<Model, UUID>,
        plan: KeyPath<Model, String>,
        planKey: String
    ) throws -> [UUID: Model] {
        let all = try context.fetch(FetchDescriptor<Model>())
        var result: [UUID: Model] = [:]
        for model in all where model[keyPath: plan] == planKey {
            result[model[keyPath: id]] = model
        }
        return result
    }

    private func insert<Model: PersistentModel>(_ model: Model) -> Model {
        context.insert(model)
        return model
    }

    private func archive<Model: PersistentModel>(_ models: [UUID: Model], keeping seen: Set<UUID>, _ mark: (Model) -> Void) {
        for (id, model) in models where !seen.contains(id) {
            mark(model)
        }
    }
}
