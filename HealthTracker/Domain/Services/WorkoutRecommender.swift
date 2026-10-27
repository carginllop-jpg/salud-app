import Foundation

/// Ciclo 1 → 2 → 3 → 4 → 1 basado en la última sesión completada, no en el calendario.
enum WorkoutRecommender {
    struct Candidate: Equatable, Sendable {
        let id: UUID
        let dayIndex: Int
    }

    static func suggestedTemplateID(templates: [Candidate], lastCompletedTemplateID: UUID?) -> UUID? {
        let ordered = templates.sorted { $0.dayIndex < $1.dayIndex }
        guard let first = ordered.first else { return nil }
        guard let lastCompletedTemplateID,
              let index = ordered.firstIndex(where: { $0.id == lastCompletedTemplateID })
        else { return first.id }
        return ordered[(index + 1) % ordered.count].id
    }
}
