import Foundation

/// Serie completada con todo el contexto necesario para las gráficas de MEJORA.
struct ProgressSetRecord: Equatable, Sendable {
    let sessionID: UUID
    let sessionDate: Date
    let movementKey: String
    let exerciseName: String
    let muscleGroup: MuscleGroup
    let weightKg: Decimal
    let reps: Int
    let isRestPause: Bool
    let usedAlternative: Bool

    var sample: SetSample { SetSample(weightKg: weightKg, reps: reps, isRestPause: isRestPause) }
}

struct ChartPoint: Identifiable, Equatable, Sendable {
    let date: Date
    let value: Decimal

    var id: Date { date }
}

struct MovementOption: Identifiable, Hashable, Sendable {
    let key: String
    let name: String

    var id: String { key }
}

enum ProgressPeriod: String, CaseIterable, Identifiable, Sendable {
    case fourWeeks, threeMonths, sixMonths, oneYear, all

    var id: String { rawValue }

    var label: String {
        switch self {
        case .fourWeeks: String(localized: "4 SEM")
        case .threeMonths: String(localized: "3 MESES")
        case .sixMonths: String(localized: "6 MESES")
        case .oneYear: String(localized: "1 AÑO")
        case .all: String(localized: "HISTÓRICO")
        }
    }

    func startDate(from now: Date, calendar: Calendar = .current) -> Date? {
        switch self {
        case .fourWeeks: calendar.date(byAdding: .weekOfYear, value: -4, to: now)
        case .threeMonths: calendar.date(byAdding: .month, value: -3, to: now)
        case .sixMonths: calendar.date(byAdding: .month, value: -6, to: now)
        case .oneYear: calendar.date(byAdding: .year, value: -1, to: now)
        case .all: nil
        }
    }
}

/// Cálculos de MEJORA. Nunca suma pesos de ejercicios distintos: la fuerza se compara por
/// movimiento (e1RM) y los grupos musculares solo por volumen.
enum ProgressCalculator {
    static func movements(in records: [ProgressSetRecord]) -> [MovementOption] {
        var names: [String: String] = [:]
        for record in records where !record.usedAlternative {
            names[record.movementKey] = names[record.movementKey] ?? record.exerciseName
        }
        return names.map { MovementOption(key: $0.key, name: $0.value) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    /// Mejor e1RM por sesión para un movimiento, excluyendo series con alternativa por dolor.
    static func strengthSeries(_ records: [ProgressSetRecord], movementKey: String) -> [ChartPoint] {
        let relevant = records.filter { $0.movementKey == movementKey && !$0.usedAlternative }
        return Dictionary(grouping: relevant, by: \.sessionID)
            .compactMap { _, sets -> ChartPoint? in
                guard let date = sets.first?.sessionDate,
                      let best = ProgressMath.bestEstimatedOneRepMax(sets.map(\.sample))
                else { return nil }
                return ChartPoint(date: date, value: best)
            }
            .sorted { $0.date < $1.date }
    }

    static func bestWeight(_ records: [ProgressSetRecord], movementKey: String) -> Decimal? {
        ProgressMath.bestWeight(records.filter { $0.movementKey == movementKey && !$0.usedAlternative }.map(\.sample))
    }

    static func sessionVolumes(_ records: [ProgressSetRecord]) -> [ChartPoint] {
        Dictionary(grouping: records, by: \.sessionID)
            .compactMap { _, sets -> ChartPoint? in
                guard let date = sets.first?.sessionDate else { return nil }
                return ChartPoint(date: date, value: ProgressMath.volume(sets.map(\.sample)))
            }
            .sorted { $0.date < $1.date }
    }

    /// Volumen semanal de un grupo muscular (semana que empieza según el calendario del usuario).
    static func weeklyVolume(
        _ records: [ProgressSetRecord],
        muscleGroup: MuscleGroup,
        calendar: Calendar = .current
    ) -> [ChartPoint] {
        let relevant = records.filter { $0.muscleGroup == muscleGroup }
        let grouped = Dictionary(grouping: relevant) { record in
            calendar.dateInterval(of: .weekOfYear, for: record.sessionDate)?.start ?? record.sessionDate
        }
        return grouped
            .map { week, sets in ChartPoint(date: week, value: ProgressMath.volume(sets.map(\.sample))) }
            .sorted { $0.date < $1.date }
    }

    static func trainedGroups(_ records: [ProgressSetRecord]) -> [MuscleGroup] {
        let present = Set(records.map(\.muscleGroup))
        return MuscleGroup.allCases.filter(present.contains)
    }
}
