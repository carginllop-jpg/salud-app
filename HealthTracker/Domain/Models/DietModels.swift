import Foundation
import SwiftData

extension SchemaV1 {
    @Model
    final class DietMealTemplate {
        @Attribute(.unique) var id: UUID
        var key: String
        var planKey: String
        var mealTypeRaw: String
        var name: String
        /// Nombre en el documento original ("Comida 1"...).
        var sourceLabel: String
        var sortOrder: Int
        var isArchived: Bool

        init(id: UUID, key: String, planKey: String, mealType: MealType, name: String, sourceLabel: String, sortOrder: Int) {
            self.id = id
            self.key = key
            self.planKey = planKey
            self.mealTypeRaw = mealType.rawValue
            self.name = name
            self.sourceLabel = sourceLabel
            self.sortOrder = sortOrder
            self.isArchived = false
        }

        var mealType: MealType { MealType(rawValue: mealTypeRaw) ?? .desayuno }
    }

    @Model
    final class FoodCategory {
        @Attribute(.unique) var id: UUID
        var key: String
        var planKey: String
        var mealTemplateID: UUID
        var kindRaw: String
        var sortOrder: Int
        var isArchived: Bool

        init(id: UUID, key: String, planKey: String, mealTemplateID: UUID, kind: FoodCategoryKind, sortOrder: Int) {
            self.id = id
            self.key = key
            self.planKey = planKey
            self.mealTemplateID = mealTemplateID
            self.kindRaw = kind.rawValue
            self.sortOrder = sortOrder
            self.isArchived = false
        }

        var kind: FoodCategoryKind { FoodCategoryKind(rawValue: kindRaw) ?? .protein }
    }

    /// Un componente de una alternativa. Varias filas con el mismo `alternativeIndex`
    /// forman una sola opción (p. ej. "2 huevos + 100 g de claras").
    @Model
    final class FoodOption {
        @Attribute(.unique) var id: UUID
        var planKey: String
        var categoryID: UUID
        var alternativeIndex: Int
        var componentIndex: Int
        var food: String
        /// Unidad canónica. `nil` cuando el plan expresa la cantidad en unidades domésticas.
        var grams: Decimal?
        var quantityText: String?
        var condition: String?
        var note: String?
        var gramsPerTablespoon: Decimal?
        var gramsPerTeaspoon: Decimal?
        /// Verdadero cuando existe equivalencia doméstica, que siempre es aproximada.
        var isApproximate: Bool
        var isArchived: Bool

        init(
            id: UUID,
            planKey: String,
            categoryID: UUID,
            alternativeIndex: Int,
            componentIndex: Int,
            food: String,
            grams: Decimal?,
            quantityText: String?,
            condition: String?,
            note: String?,
            gramsPerTablespoon: Decimal?,
            gramsPerTeaspoon: Decimal?
        ) {
            self.id = id
            self.planKey = planKey
            self.categoryID = categoryID
            self.alternativeIndex = alternativeIndex
            self.componentIndex = componentIndex
            self.food = food
            self.grams = grams
            self.quantityText = quantityText
            self.condition = condition
            self.note = note
            self.gramsPerTablespoon = gramsPerTablespoon
            self.gramsPerTeaspoon = gramsPerTeaspoon
            self.isApproximate = gramsPerTablespoon != nil || gramsPerTeaspoon != nil
            self.isArchived = false
        }
    }

    /// Texto secundario de los planes: métodos, actividad, hidratación, suplementación, pautas.
    @Model
    final class PlanNote {
        @Attribute(.unique) var id: UUID
        var key: String
        var planKey: String
        var sectionRaw: String
        var title: String
        var value: String?
        var body: String?
        var grams: Decimal?
        var gramsPerTablespoon: Decimal?
        var gramsPerTeaspoon: Decimal?
        var sortOrder: Int
        var isArchived: Bool

        init(
            id: UUID,
            key: String,
            planKey: String,
            section: PlanNoteSection,
            title: String,
            value: String?,
            body: String?,
            grams: Decimal?,
            gramsPerTablespoon: Decimal?,
            gramsPerTeaspoon: Decimal?,
            sortOrder: Int
        ) {
            self.id = id
            self.key = key
            self.planKey = planKey
            self.sectionRaw = section.rawValue
            self.title = title
            self.value = value
            self.body = body
            self.grams = grams
            self.gramsPerTablespoon = gramsPerTablespoon
            self.gramsPerTeaspoon = gramsPerTeaspoon
            self.sortOrder = sortOrder
            self.isArchived = false
        }

        var section: PlanNoteSection { PlanNoteSection(rawValue: sectionRaw) ?? .note }
    }
}
