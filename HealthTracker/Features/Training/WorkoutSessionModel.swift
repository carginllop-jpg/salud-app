import Foundation
import Observation

enum SetField: Hashable {
    case weight(exerciseID: UUID, setNumber: Int)
    case reps(exerciseID: UUID, setNumber: Int)
    case rir(exerciseID: UUID, setNumber: Int)
}

/// Estado editable de una sesión. Cada cambio válido se guarda al instante en SwiftData;
/// los textos inválidos se conservan en pantalla con un aviso y no se persisten.
@MainActor
@Observable
final class WorkoutSessionModel {
    struct SetRow: Identifiable, Equatable {
        let setNumber: Int
        let targetLabel: String
        let isRestPause: Bool
        let targetRIR: Int?
        var weightText: String
        var repsText: String
        var rirText: String
        var completed: Bool
        var errorMessage: String?
        var previousText: String?

        var id: Int { setNumber }
    }

    struct ExerciseCard: Identifiable, Equatable {
        let id: UUID
        let index: Int
        let name: String
        let muscleGroup: String
        let notes: String?
        let painAlternative: String?
        let methodLabel: String?
        let targetSummary: String
        var usedAlternative: Bool
        var previousSummary: String?
        var rows: [SetRow]
    }

    private(set) var title = ""
    private(set) var dateText = ""
    private(set) var isCompleted = false
    private(set) var loadError: String?
    var cards: [ExerciseCard] = []
    var finishError: String?
    /// Disparadores de feedback háptico.
    private(set) var completedSetTrigger = 0
    private(set) var finishTrigger = 0

    private let repository: any TrainingRepository
    private let profileID: UUID
    private let sessionID: UUID
    private let formatter: WeightFormatter
    private var session: WorkoutSession?

    init(repository: any TrainingRepository, profileID: UUID, sessionID: UUID, weightUnit: WeightUnit) {
        self.repository = repository
        self.profileID = profileID
        self.sessionID = sessionID
        self.formatter = WeightFormatter(unit: weightUnit)
    }

    var unitSymbol: String { formatter.unit.symbol }

    /// Orden de navegación del teclado: peso → reps → RIR → siguiente serie.
    var fieldOrder: [SetField] {
        cards.flatMap { card in
            card.rows.flatMap { row in
                [
                    SetField.weight(exerciseID: card.id, setNumber: row.setNumber),
                    .reps(exerciseID: card.id, setNumber: row.setNumber),
                    .rir(exerciseID: card.id, setNumber: row.setNumber),
                ]
            }
        }
    }

    func load() {
        do {
            guard let session = try repository.session(id: sessionID),
                  let template = try repository.workoutTemplate(id: session.workoutTemplateID)
            else {
                loadError = String(localized: "La sesión ya no existe.")
                return
            }
            self.session = session
            title = template.title
            dateText = session.date.dayAndTimeText
            isCompleted = session.status == .completed

            let logs = try repository.exerciseLogs(sessionID: sessionID)
            let sets = try repository.setLogs(sessionID: sessionID)
            cards = try repository.exercises(workoutTemplateID: template.id).enumerated().map { index, exercise in
                let usedAlternative = logs.first { $0.exerciseTemplateID == exercise.id }?.usedAlternative ?? false
                let targets = try repository.setTargets(exerciseTemplateID: exercise.id)
                let existing = sets.filter { $0.exerciseTemplateID == exercise.id }
                var card = ExerciseCard(
                    id: exercise.id,
                    index: index,
                    name: exercise.name,
                    muscleGroup: exercise.muscleGroup.displayName,
                    notes: exercise.notes,
                    painAlternative: exercise.painAlternative,
                    methodLabel: exercise.intensityMethod?.label,
                    targetSummary: TargetFormatter.summary(targets),
                    usedAlternative: usedAlternative,
                    previousSummary: nil,
                    rows: makeRows(targets: targets, existing: existing)
                )
                try attachPrevious(to: &card)
                return card
            }
        } catch {
            loadError = error.localizedDescription
        }
    }

    // MARK: Edición

    func updateWeight(exerciseID: UUID, setNumber: Int, text: String) {
        mutateRow(exerciseID: exerciseID, setNumber: setNumber) { $0.weightText = text }
    }

    func updateReps(exerciseID: UUID, setNumber: Int, text: String) {
        mutateRow(exerciseID: exerciseID, setNumber: setNumber) { $0.repsText = text }
    }

    func updateRIR(exerciseID: UUID, setNumber: Int, text: String) {
        mutateRow(exerciseID: exerciseID, setNumber: setNumber) { $0.rirText = text }
    }

    func toggleCompleted(exerciseID: UUID, setNumber: Int) {
        var becameCompleted = false
        mutateRow(exerciseID: exerciseID, setNumber: setNumber) { row in
            row.completed.toggle()
            becameCompleted = row.completed
        }
        if becameCompleted { completedSetTrigger += 1 }
    }

    func setUsedAlternative(_ used: Bool, exerciseID: UUID) {
        guard let session, let cardIndex = cards.firstIndex(where: { $0.id == exerciseID }) else { return }
        do {
            try repository.setUsedAlternative(used, exerciseTemplateID: exerciseID, in: session)
            cards[cardIndex].usedAlternative = used
            try attachPrevious(to: &cards[cardIndex])
        } catch {
            finishError = error.localizedDescription
        }
    }

    @discardableResult
    func finish() -> Bool {
        guard let session else { return false }
        do {
            try repository.finish(session)
            isCompleted = true
            finishTrigger += 1
            return true
        } catch {
            finishError = error.localizedDescription
            return false
        }
    }

    // MARK: Interno

    private func mutateRow(exerciseID: UUID, setNumber: Int, _ change: (inout SetRow) -> Void) {
        guard let cardIndex = cards.firstIndex(where: { $0.id == exerciseID }),
              let rowIndex = cards[cardIndex].rows.firstIndex(where: { $0.setNumber == setNumber })
        else { return }
        change(&cards[cardIndex].rows[rowIndex])
        persist(cardIndex: cardIndex, rowIndex: rowIndex)
    }

    private func persist(cardIndex: Int, rowIndex: Int) {
        guard let session else { return }
        let row = cards[cardIndex].rows[rowIndex]
        do {
            let entry = try parse(row)
            try repository.saveSet(entry, setNumber: row.setNumber, exerciseTemplateID: cards[cardIndex].id, in: session)
            cards[cardIndex].rows[rowIndex].errorMessage = nil
        } catch {
            cards[cardIndex].rows[rowIndex].errorMessage = error.localizedDescription
        }
    }

    private func parse(_ row: SetRow) throws -> SetEntry {
        SetEntry(
            weightKg: try optional(row.weightText) { formatter.kilograms(from: $0) },
            reps: try optional(row.repsText, DecimalInput.parseInteger),
            rir: try optional(row.rirText, DecimalInput.parseInteger),
            completed: row.completed
        )
    }

    private func optional<Value>(_ text: String, _ parse: (String) -> Value?) throws -> Value? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        guard let value = parse(trimmed) else { throw ValidationError.invalidNumber }
        return value
    }

    private func makeRows(targets: [SetTarget], existing: [SetLog]) -> [SetRow] {
        let bySetNumber = Dictionary(existing.map { ($0.setNumber, $0) }, uniquingKeysWith: { first, _ in first })
        let targetByNumber = Dictionary(targets.map { ($0.setNumber, $0) }, uniquingKeysWith: { first, _ in first })
        let count = max(targets.count, existing.map(\.setNumber).max() ?? 0)
        guard count > 0 else { return [] }
        return (1...count).map { number in
            let target = targetByNumber[number]
            let log = bySetNumber[number]
            return SetRow(
                setNumber: number,
                targetLabel: target.map(TargetFormatter.repsLabel) ?? "—",
                isRestPause: target?.setType == .restPause,
                targetRIR: target?.targetRIR,
                weightText: log?.weightKg.map { formatter.editable(kilograms: $0) } ?? "",
                repsText: log?.reps.map(String.init) ?? "",
                rirText: log?.rir.map(String.init) ?? "",
                completed: log?.completed ?? false,
                errorMessage: nil,
                previousText: nil
            )
        }
    }

    private func attachPrevious(to card: inout ExerciseCard) throws {
        let previous = try repository.previousSets(
            profileID: profileID,
            exerciseTemplateID: card.id,
            usedAlternative: card.usedAlternative,
            excludingSessionID: sessionID
        )
        let bySetNumber = Dictionary(previous.map { ($0.setNumber, $0) }, uniquingKeysWith: { first, _ in first })
        for index in card.rows.indices {
            card.rows[index].previousText = bySetNumber[card.rows[index].setNumber].map(describe)
        }
        if let first = previous.first, let session = try repository.session(id: first.sessionID) {
            let summary = previous.map(describe).joined(separator: " · ")
            card.previousSummary = String(localized: "Última vez (\(session.date.shortDayText)): \(summary)")
        } else {
            card.previousSummary = nil
        }
    }

    private func describe(_ set: SetLog) -> String {
        let weight = set.weightKg.map { formatter.string(kilograms: $0) } ?? "—"
        let reps = set.reps.map(String.init) ?? "—"
        return "\(weight)×\(reps)"
    }
}
