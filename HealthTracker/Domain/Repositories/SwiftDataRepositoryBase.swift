import Foundation
import SwiftData

/// Dependencias comunes de los repositorios: contexto principal, reloj inyectable y aviso de cambios
/// locales para que la sincronización programe un envío.
@MainActor
class SwiftDataRepositoryBase {
    let context: ModelContext
    let clock: () -> Date
    private let onLocalChange: @MainActor () -> Void

    init(
        context: ModelContext,
        clock: @escaping () -> Date = { Date() },
        onLocalChange: @escaping @MainActor () -> Void = {}
    ) {
        self.context = context
        self.clock = clock
        self.onLocalChange = onLocalChange
    }

    func commit(notifySync: Bool = true) throws {
        guard context.hasChanges else { return }
        try context.save()
        if notifySync { onLocalChange() }
    }

    func first<Model: PersistentModel>(_ descriptor: FetchDescriptor<Model>) throws -> Model? {
        var limited = descriptor
        limited.fetchLimit = 1
        return try context.fetch(limited).first
    }

    func insert<Model: PersistentModel>(_ model: Model) -> Model {
        context.insert(model)
        return model
    }

    func fetchPlanNotes(planKey: String, section: PlanNoteSection) throws -> [PlanNote] {
        let raw = section.rawValue
        return try context.fetch(FetchDescriptor<PlanNote>(
            predicate: #Predicate { $0.planKey == planKey && $0.sectionRaw == raw && $0.isArchived == false },
            sortBy: [SortDescriptor(\PlanNote.sortOrder)]
        ))
    }
}
