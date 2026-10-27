import Foundation
import Observation

struct BodyMetricRow: Identifiable, Equatable {
    let id: UUID
    let day: String
    let date: Date
    let weightKg: Decimal
    let bodyFatPercent: Decimal?
}

@MainActor
@Observable
final class ProgressModel {
    var period: ProgressPeriod = .threeMonths {
        didSet { if oldValue != period { reloadTraining() } }
    }
    var selectedMovementKey: String? {
        didSet { if oldValue != selectedMovementKey { recomputeStrength() } }
    }
    var selectedGroup: MuscleGroup? {
        didSet { if oldValue != selectedGroup { recomputeGroup() } }
    }

    private(set) var movements: [MovementOption] = []
    private(set) var strengthPoints: [ChartPoint] = []
    private(set) var bestWeightKg: Decimal?
    private(set) var bestEstimatedOneRepMax: Decimal?
    private(set) var sessionVolumes: [ChartPoint] = []
    private(set) var groups: [MuscleGroup] = []
    private(set) var groupWeekly: [ChartPoint] = []
    private(set) var metrics: [BodyMetricRow] = []
    private(set) var sealEquivalentKg: Decimal = AppSettings.defaultSealEquivalentKg
    private(set) var unit: WeightUnit = .kg

    var weightText = ""
    var fatText = ""
    var entryMessage: String?
    var errorMessage: String?
    private(set) var savedTrigger = 0

    private let profileID: UUID
    private let progress: any ProgressRepository
    private let metricsRepository: any MetricsRepository
    private let settings: any SettingsRepository
    private let clock: () -> Date
    private var records: [ProgressSetRecord] = []

    init(
        profileID: UUID,
        progress: any ProgressRepository,
        metrics: any MetricsRepository,
        settings: any SettingsRepository,
        clock: @escaping () -> Date = { Date() }
    ) {
        self.profileID = profileID
        self.progress = progress
        self.metricsRepository = metrics
        self.settings = settings
        self.clock = clock
    }

    var formatter: WeightFormatter { WeightFormatter(unit: unit) }

    var latestMetric: BodyMetricRow? { metrics.last }

    var weightPoints: [ChartPoint] {
        metrics.map { ChartPoint(date: $0.date, value: unit.fromKilograms($0.weightKg)) }
    }

    var fatPoints: [ChartPoint] {
        metrics.compactMap { row in row.bodyFatPercent.map { ChartPoint(date: row.date, value: $0) } }
    }

    func load() {
        if let current = try? settings.settings() {
            sealEquivalentKg = current.sealEquivalentKg
            unit = current.weightUnit
        }
        reloadTraining()
        reloadMetrics()
        prefillToday()
    }

    func reloadTraining() {
        do {
            records = try progress.progressRecords(profileID: profileID, since: period.startDate(from: clock()))
        } catch {
            records = []
            errorMessage = error.localizedDescription
        }
        movements = ProgressCalculator.movements(in: records)
        if selectedMovementKey == nil || !movements.contains(where: { $0.key == selectedMovementKey }) {
            selectedMovementKey = movements.first?.key
        }
        sessionVolumes = ProgressCalculator.sessionVolumes(records)
        groups = ProgressCalculator.trainedGroups(records)
        if selectedGroup == nil || !groups.contains(where: { $0 == selectedGroup }) {
            selectedGroup = groups.first
        }
        recomputeStrength()
        recomputeGroup()
    }

    func reloadMetrics() {
        do {
            metrics = try metricsRepository.metrics(profileID: profileID).map { metric in
                BodyMetricRow(
                    id: metric.id,
                    day: metric.day,
                    date: DayKey.date(from: metric.day) ?? metric.measuredAt,
                    weightKg: metric.weightKg,
                    bodyFatPercent: metric.bodyFatPercent
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: Entrada rápida

    var todayKey: String { DayKey.string(for: clock()) }

    func prefillToday() {
        guard let today = metrics.first(where: { $0.day == todayKey }) else { return }
        weightText = formatter.editable(kilograms: today.weightKg)
        fatText = today.bodyFatPercent.map { DecimalDisplay.editable($0) } ?? ""
    }

    @discardableResult
    func saveToday() -> Bool {
        save(day: todayKey, weightText: weightText, fatText: fatText)
    }

    @discardableResult
    func save(day: String, weightText: String, fatText: String) -> Bool {
        guard let weight = formatter.kilograms(from: weightText) else {
            entryMessage = String(localized: "Introduce un peso corporal válido.")
            return false
        }
        let trimmedFat = fatText.trimmingCharacters(in: .whitespacesAndNewlines)
        let fat: Decimal?
        if trimmedFat.isEmpty {
            fat = nil
        } else if let parsed = DecimalInput.parse(trimmedFat) {
            fat = parsed
        } else {
            entryMessage = String(localized: "Introduce un porcentaje de grasa válido.")
            return false
        }
        do {
            try metricsRepository.saveMetric(profileID: profileID, day: day, weightKg: weight, bodyFatPercent: fat)
            entryMessage = nil
            savedTrigger += 1
            reloadMetrics()
            return true
        } catch {
            entryMessage = error.localizedDescription
            return false
        }
    }

    func delete(_ row: BodyMetricRow) {
        do {
            if let metric = try metricsRepository.metric(profileID: profileID, day: row.day) {
                try metricsRepository.deleteMetric(metric)
            }
            reloadMetrics()
            if row.day == todayKey {
                weightText = ""
                fatText = ""
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: Texto de apoyo

    func sealText(kilograms: Decimal) -> String? {
        SealFormatter.string(kilograms: kilograms, sealEquivalentKg: sealEquivalentKg)
    }

    var sealFootnote: String {
        String(localized: "Equivalencia recreativa: 1 foca = \(DecimalDisplay.string(sealEquivalentKg)) kg. Cámbiala en Ajustes.")
    }

    // MARK: Cálculos

    private func recomputeStrength() {
        guard let key = selectedMovementKey else {
            strengthPoints = []
            bestWeightKg = nil
            bestEstimatedOneRepMax = nil
            return
        }
        strengthPoints = ProgressCalculator.strengthSeries(records, movementKey: key)
        bestWeightKg = ProgressCalculator.bestWeight(records, movementKey: key)
        bestEstimatedOneRepMax = strengthPoints.map(\.value).max()
    }

    private func recomputeGroup() {
        guard let group = selectedGroup else {
            groupWeekly = []
            return
        }
        groupWeekly = ProgressCalculator.weeklyVolume(records, muscleGroup: group)
    }
}
