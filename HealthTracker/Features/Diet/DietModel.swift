import Foundation
import Observation

struct DietAlternativeViewData: Identifiable, Equatable {
    let id: Int
    let text: String
    let details: [String]
}

struct DietCategoryViewData: Identifiable, Equatable {
    let id: UUID
    let title: String
    let alternatives: [DietAlternativeViewData]
}

struct DietMealViewData: Identifiable, Equatable {
    let id: UUID
    let mealType: MealType
    let name: String
    let sourceLabel: String
    let categories: [DietCategoryViewData]
}

struct DietNoteViewData: Identifiable, Equatable {
    let id: UUID
    let title: String
    let value: String?
    let detail: String?
}

/// Prepara el plan de dieta para mostrarlo tal cual: gramos como unidad canónica y equivalencias
/// domésticas solo cuando la semilla las define, siempre marcadas con "≈".
@MainActor
@Observable
final class DietModel {
    private(set) var meals: [DietMealViewData] = []
    private(set) var disclaimer: String?
    private(set) var hydration: [DietNoteViewData] = []
    private(set) var dessert: [DietNoteViewData] = []
    private(set) var supplementIntro: String?
    private(set) var supplements: [DietNoteViewData] = []
    private(set) var guidelines: [DietNoteViewData] = []
    private(set) var notes: [DietNoteViewData] = []
    private(set) var loadError: String?

    private let repository: any DietRepository
    private let planKey: String

    init(repository: any DietRepository, planKey: String) {
        self.repository = repository
        self.planKey = planKey
    }

    func load() {
        do {
            meals = try repository.meals(planKey: planKey).map { meal in
                DietMealViewData(
                    id: meal.id,
                    mealType: meal.mealType,
                    name: meal.name,
                    sourceLabel: meal.sourceLabel,
                    categories: try repository.categories(mealTemplateID: meal.id).map { category in
                        DietCategoryViewData(
                            id: category.id,
                            title: category.kind.displayName,
                            alternatives: Self.alternatives(from: try repository.options(categoryID: category.id))
                        )
                    }
                )
            }
            disclaimer = try repository.planNotes(planKey: planKey, section: .disclaimer).first?.title
            hydration = try viewData(.hydration)
            dessert = try viewData(.dessert)
            supplementIntro = try repository.planNotes(planKey: planKey, section: .supplementInfo).first?.body
            supplements = try viewData(.supplement)
            guidelines = try viewData(.guideline)
            notes = try viewData(.note)
        } catch {
            loadError = error.localizedDescription
        }
    }

    static func alternatives(from options: [FoodOption]) -> [DietAlternativeViewData] {
        let grouped = Dictionary(grouping: options, by: \.alternativeIndex)
        return grouped.keys.sorted().map { index in
            let components = (grouped[index] ?? []).sorted { $0.componentIndex < $1.componentIndex }
            return DietAlternativeViewData(
                id: index,
                text: components.map(componentText).joined(separator: " + "),
                details: components.flatMap(details)
            )
        }
    }

    static func componentText(_ option: FoodOption) -> String {
        if let grams = option.grams {
            return "\(option.food) · \(DecimalDisplay.string(grams, maxFractionDigits: 1)) g"
        }
        return option.quantityText ?? option.food
    }

    static func details(_ option: FoodOption) -> [String] {
        var lines: [String] = []
        if let condition = option.condition { lines.append(condition) }
        if let note = option.note { lines.append(note) }
        if let grams = option.grams,
           let approximation = HouseholdMeasure.approximate(
               grams: grams,
               gramsPerTablespoon: option.gramsPerTablespoon,
               gramsPerTeaspoon: option.gramsPerTeaspoon
           ) {
            lines.append(String(localized: "\(option.food): \(HouseholdMeasure.label(approximation)) (aproximado, depende del ingrediente)"))
        }
        return lines
    }

    private func viewData(_ section: PlanNoteSection) throws -> [DietNoteViewData] {
        try repository.planNotes(planKey: planKey, section: section).map { note in
            var detail = note.body
            if let grams = note.grams,
               let approximation = HouseholdMeasure.approximate(
                   grams: grams,
                   gramsPerTablespoon: note.gramsPerTablespoon,
                   gramsPerTeaspoon: note.gramsPerTeaspoon
               ) {
                let approx = HouseholdMeasure.label(approximation)
                detail = [approx, detail].compactMap { $0 }.joined(separator: " · ")
            }
            return DietNoteViewData(id: note.id, title: note.title, value: note.value, detail: detail)
        }
    }
}
