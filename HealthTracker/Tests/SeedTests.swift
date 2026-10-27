import Foundation
import SwiftData
import Testing
@testable import HealthTracker

@Suite("Semillas")
@MainActor
struct SeedTests {
    @Test func cargaCuatroDiasYTreintaYUnEjercicios() throws {
        let env = try TestEnvironment()
        let planKey = try env.cristian.trainingPlanKey
        let templates = try env.training.workoutTemplates(planKey: planKey)
        #expect(templates.map(\.name) == ["PUSH", "PULL", "LEG", "TORSO"])
        let counts = try templates.map { try env.training.exercises(workoutTemplateID: $0.id).count }
        #expect(counts == [8, 7, 8, 8])
    }

    @Test func transcripcionDeSeriesClave() throws {
        let env = try TestEnvironment()
        func summary(day: Int, name: String) throws -> String {
            let exercises = try env.training.exercises(workoutTemplateID: env.template(dayIndex: day).id)
            let exercise = try #require(exercises.first { $0.name == name })
            return TargetFormatter.summary(try env.training.setTargets(exerciseTemplateID: exercise.id))
        }
        #expect(try summary(day: 1, name: "Press inclinado MC") == "1×7–9 · 2×10–12")
        #expect(try summary(day: 1, name: "Contractora") == "2×10–12 · 1 rest-pause")
        #expect(try summary(day: 2, name: "Remo Gironda agarre ancho") == "2×10–12 · 1×12–15")
        #expect(try summary(day: 3, name: "Gemelo de pie") == "1×12–15 · 1×15–20")
        #expect(try summary(day: 3, name: "Sentadilla búlgara") == "1×7–9 · 2×9–12")
        #expect(try summary(day: 4, name: "Cruces de polea sentado") == "3×12–15")

        let press = try #require(try env.training.exercises(workoutTemplateID: env.template(dayIndex: 1).id).first { $0.name == "Press plano MP" })
        #expect(press.painAlternative == "Press plano máquina")
        let cruces = try #require(try env.training.exercises(workoutTemplateID: env.template(dayIndex: 4).id).last)
        #expect(cruces.intensityMethod == .failure)
        #expect(try env.training.setTargets(exerciseTemplateID: cruces.id).allSatisfy { $0.targetRIR == 0 })
    }

    @Test func dietaReproduceCantidadesDelPDF() throws {
        let env = try TestEnvironment()
        let meals = try env.diet.meals(planKey: try env.cristian.dietPlanKey)
        #expect(meals.map(\.name) == ["DESAYUNO", "COMIDA", "MERIENDA", "CENA"])
        #expect(meals.map(\.sourceLabel) == ["Comida 1", "Comida 2", "Comida 3", "Comida 4"])

        func texts(_ meal: DietMealTemplate, _ kind: FoodCategoryKind) throws -> [String] {
            let category = try #require(try env.diet.categories(mealTemplateID: meal.id).first { $0.kind == kind })
            return DietModel.alternatives(from: try env.diet.options(categoryID: category.id)).map(\.text)
        }
        #expect(try texts(meals[0], .protein) == [
            "2 huevos + Claras · 100 g",
            "Vegan protein / whey protein · 25 g",
            "Queso fresco batido 0 % / yogur griego light · 250 g",
        ])
        #expect(try texts(meals[0], .carbohydrate) == ["Avena · 60 g", "Cereales · 60 g", "Pan · 80 g"])
        #expect(try texts(meals[1], .carbohydrate) == ["Patata o boniato · 300 g", "Arroz o pasta · 75 g", "Ñoquis · 150 g"])
        #expect(try texts(meals[2], .protein).last == "Pavo / jamón York · 90 g")
        #expect(try texts(meals[3], .carbohydrate) == ["Patata o boniato · 300 g", "Arroz o pasta · 75 g"])
        #expect(try texts(meals[3], .fat) == ["AOVE · 10 g", "Aguacate · 70 g"])
    }

    @Test func reimportarNoDuplica() throws {
        let env = try TestEnvironment()
        let before = try env.context.fetchCount(FetchDescriptor<ExerciseTemplate>())
        let optionsBefore = try env.context.fetchCount(FetchDescriptor<FoodOption>())
        try SeedImporter(context: env.context, bundle: .main).importIfNeeded(force: true)
        try SeedImporter(context: env.context, bundle: .main).importIfNeeded()
        #expect(try env.context.fetchCount(FetchDescriptor<ExerciseTemplate>()) == before)
        #expect(try env.context.fetchCount(FetchDescriptor<FoodOption>()) == optionsBefore)
        #expect(try env.context.fetchCount(FetchDescriptor<UserProfile>()) == 2)
        #expect(try env.context.fetchCount(FetchDescriptor<AppSettings>()) == 1)
    }

    @Test func nuevaVersionConservaHistorialYArchivaLoEliminado() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        try env.completeSession(profile: cristian, dayIndex: 1, sets: [(80, 9)])
        let original = try SeedLoader.loadTraining(bundle: .main)
        let renamedKey = original.workouts[0].exercises[0].key
        let removedKey = original.workouts[0].exercises[1].key

        let modified = try modifiedTrainingSeed(from: original) { json in
            json["seedVersion"] = original.seedVersion + 1
            var workouts = json["workouts"] as! [[String: Any]]
            var exercises = workouts[0]["exercises"] as! [[String: Any]]
            exercises[0]["name"] = "Press inclinado mancuernas"
            exercises.remove(at: 1)
            workouts[0]["exercises"] = exercises
            json["workouts"] = workouts
        }
        let result = try SeedImporter(context: env.context, trainingSeed: modified, dietSeed: SeedLoader.loadDiet(bundle: .main))
            .importIfNeeded()
        #expect(result.importedTrainingVersion == original.seedVersion + 1)

        let renamed = try #require(try env.training.exerciseTemplate(id: StableID.exerciseTemplate(renamedKey)))
        #expect(renamed.name == "Press inclinado mancuernas")
        let removed = try #require(try env.training.exerciseTemplate(id: StableID.exerciseTemplate(removedKey)))
        #expect(removed.isArchived)
        let previous = try env.training.previousSets(
            profileID: cristian.id,
            exerciseTemplateID: renamed.id,
            usedAlternative: false,
            excludingSessionID: nil
        )
        #expect(previous.map(\.weightKg) == [80])
        #expect(try env.training.completedSessions(profileID: cristian.id).count == 1)
    }

    private func modifiedTrainingSeed(from seed: TrainingSeed, edit: (inout [String: Any]) -> Void) throws -> TrainingSeed {
        let url = try #require(Bundle.main.url(forResource: "training", withExtension: "json"))
        var json = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        edit(&json)
        return try JSONDecoder().decode(TrainingSeed.self, from: JSONSerialization.data(withJSONObject: json))
    }
}
