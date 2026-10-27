import Foundation
import Testing
@testable import HealthTracker

@Suite("UUID deterministas")
struct DeterministicUUIDTests {
    @Test("Coincide con el vector de referencia de RFC 9562 / Python uuid5")
    func referenceVector() throws {
        let dnsNamespace = try #require(UUID(uuidString: "6BA7B810-9DAD-11D1-80B4-00C04FD430C8"))
        let value = DeterministicUUID.make("python.org", namespace: dnsNamespace)
        #expect(value.uuidString == "886313E1-3B8A-5372-9B90-0C9AEE199E5D")
    }

    @Test func estableYDistintoPorClave() {
        #expect(StableID.exerciseTemplate("d1.press-inclinado-mc") == StableID.exerciseTemplate("d1.press-inclinado-mc"))
        #expect(StableID.exerciseTemplate("d1.press-inclinado-mc") != StableID.exerciseTemplate("d1.press-plano-mp"))
        #expect(StableID.profile("cristian") != StableID.profile("carlos"))
    }
}

@Suite("Validación y entrada numérica")
struct ValidationTests {
    @Test func aceptaComaYPunto() {
        #expect(DecimalInput.parse("82,5") == Decimal(string: "82.5"))
        #expect(DecimalInput.parse("82.25") == Decimal(string: "82.25"))
        #expect(DecimalInput.parse(" 100 ") == 100)
        #expect(DecimalInput.parse("82,") == 82)
    }

    @Test func rechazaTextoInvalido() {
        #expect(DecimalInput.parse("") == nil)
        #expect(DecimalInput.parse("abc") == nil)
        #expect(DecimalInput.parse("1,2,3") == nil)
        #expect(DecimalInput.parse("82.555") == nil)
        #expect(DecimalInput.parse("-5") == nil)
        #expect(DecimalInput.parse("12345") == nil)
        #expect(DecimalInput.parseInteger("12") == 12)
        #expect(DecimalInput.parseInteger("1.5") == nil)
    }

    @Test func rangosDeDominio() throws {
        try Validator.liftedWeight(0)
        try Validator.liftedWeight(1000)
        #expect(throws: ValidationError.liftedWeightOutOfRange) { try Validator.liftedWeight(Decimal(string: "1000.01")) }
        try Validator.reps(0)
        try Validator.reps(100)
        #expect(throws: ValidationError.repsOutOfRange) { try Validator.reps(101) }
        #expect(throws: ValidationError.rirOutOfRange) { try Validator.rir(11) }
        try Validator.bodyWeight(20)
        try Validator.bodyWeight(400)
        #expect(throws: ValidationError.bodyWeightOutOfRange) { try Validator.bodyWeight(Decimal(string: "19.9")!) }
        #expect(throws: ValidationError.bodyWeightOutOfRange) { try Validator.bodyWeight(401) }
        try Validator.bodyFat(nil)
        try Validator.bodyFat(1)
        try Validator.bodyFat(75)
        #expect(throws: ValidationError.bodyFatOutOfRange) { try Validator.bodyFat(Decimal(string: "75.5")) }
        #expect(throws: ValidationError.bodyFatOutOfRange) { try Validator.bodyFat(Decimal(string: "0.5")) }
    }

    @Test func formatoDeRedSiemprePunto() {
        #expect(WireDecimal.string(Decimal(string: "82.5")!) == "82.5")
        #expect(WireDecimal.string(100) == "100")
        #expect(WireDecimal.decimal("0.25") == Decimal(string: "0.25"))
    }

    @Test func conversionLibras() {
        let kilograms = WeightUnit.lb.toKilograms(100)
        #expect(kilograms == Decimal(string: "45.359"))
        #expect(WeightUnit.kg.toKilograms(80) == 80)
    }

    @Test func servidorExigeHTTPS() {
        #expect(ServerURLValidator.validate("https://sync.example.workers.dev/") != nil)
        #expect(ServerURLValidator.validate("http://127.0.0.1:8787") != nil)
        #expect(ServerURLValidator.validate("http://example.com") == nil)
        #expect(ServerURLValidator.validate("ftp://example.com") == nil)
        #expect(ServerURLValidator.validate("https://user:pass@example.com") == nil)
    }
}

@Suite("Métricas de progreso")
struct ProgressMathTests {
    @Test func volumenEsSumaDePesoPorReps() {
        let sets = [SetSample(weightKg: 80, reps: 10), SetSample(weightKg: Decimal(string: "82.5")!, reps: 8)]
        #expect(ProgressMath.volume(sets) == 1460)
    }

    @Test func epley() {
        #expect(ProgressMath.estimatedOneRepMax(weightKg: 100, reps: 10) == Decimal(string: "133.33"))
        #expect(ProgressMath.estimatedOneRepMax(weightKg: 100, reps: 1) == Decimal(string: "103.33"))
        #expect(ProgressMath.estimatedOneRepMax(weightKg: 100, reps: 0) == nil)
        #expect(ProgressMath.estimatedOneRepMax(weightKg: 0, reps: 10) == nil)
    }

    @Test func e1RMExcluyeRestPause() {
        let sets = [
            SetSample(weightKg: 60, reps: 10),
            SetSample(weightKg: 60, reps: 20, isRestPause: true),
        ]
        #expect(ProgressMath.bestEstimatedOneRepMax(sets) == 80)
    }

    @Test func focasConDosDecimales() {
        #expect(ProgressMath.seals(fromKilograms: 82, sealEquivalentKg: 100) == Decimal(string: "0.82"))
        #expect(ProgressMath.seals(fromKilograms: 100, sealEquivalentKg: 300) == Decimal(string: "0.33"))
        #expect(ProgressMath.seals(fromKilograms: 250, sealEquivalentKg: 100) == Decimal(string: "2.5"))
        #expect(ProgressMath.seals(fromKilograms: 80, sealEquivalentKg: 0) == nil)
    }

    @Test func calculadoraNoMezclaMovimientos() {
        let session = UUID()
        let date = Date(timeIntervalSince1970: 1_793_000_000)
        let records = [
            ProgressSetRecord(
                sessionID: session, sessionDate: date, movementKey: "press", exerciseName: "Press",
                muscleGroup: .pecho, weightKg: 100, reps: 5, isRestPause: false, usedAlternative: false
            ),
            ProgressSetRecord(
                sessionID: session, sessionDate: date, movementKey: "curl", exerciseName: "Curl",
                muscleGroup: .biceps, weightKg: 30, reps: 12, isRestPause: false, usedAlternative: false
            ),
            ProgressSetRecord(
                sessionID: session, sessionDate: date, movementKey: "press", exerciseName: "Press",
                muscleGroup: .pecho, weightKg: 200, reps: 5, isRestPause: false, usedAlternative: true
            ),
        ]
        let strength = ProgressCalculator.strengthSeries(records, movementKey: "press")
        #expect(strength.count == 1)
        #expect(strength.first?.value == ProgressMath.estimatedOneRepMax(weightKg: 100, reps: 5))
        #expect(ProgressCalculator.bestWeight(records, movementKey: "press") == 100)
        // 100×5 + 30×12 + 200×5. Literal directo: la igualdad de Decimal con sumas no normalizadas falla en Foundation.
        #expect(ProgressCalculator.sessionVolumes(records).first?.value == 1860)
        let chest = ProgressCalculator.weeklyVolume(records, muscleGroup: .pecho)
        #expect(chest.map(\.value) == [1500])
        #expect(ProgressCalculator.movements(in: records).map(\.key) == ["curl", "press"])
    }
}

@Suite("Equivalencias domésticas")
struct HouseholdMeasureTests {
    @Test func aceiteEnCucharaditas() throws {
        let approximation = try #require(HouseholdMeasure.approximate(grams: 10, gramsPerTablespoon: Decimal(string: "13.5"), gramsPerTeaspoon: Decimal(string: "4.5")))
        #expect(approximation == .init(amount: Decimal(string: "2.2")!, unit: .teaspoon))
    }

    @Test func cremaDeFrutosSecosEnCucharadas() throws {
        let approximation = try #require(HouseholdMeasure.approximate(grams: 20, gramsPerTablespoon: 16, gramsPerTeaspoon: 5))
        #expect(approximation == .init(amount: Decimal(string: "1.3")!, unit: .tablespoon))
    }

    @Test func salSoloConCucharadita() throws {
        let approximation = try #require(HouseholdMeasure.approximate(grams: 3, gramsPerTablespoon: nil, gramsPerTeaspoon: 6))
        #expect(approximation == .init(amount: Decimal(string: "0.5")!, unit: .teaspoon))
        #expect(HouseholdMeasure.label(approximation).hasPrefix("≈"))
    }

    @Test func sinConversionNoSeInventa() {
        #expect(HouseholdMeasure.approximate(grams: 150, gramsPerTablespoon: nil, gramsPerTeaspoon: nil) == nil)
        #expect(HouseholdMeasure.approximate(grams: 0, gramsPerTablespoon: 13, gramsPerTeaspoon: 4) == nil)
    }
}

@Suite("Recomendación circular")
struct WorkoutRecommenderTests {
    private let days = (1...4).map { WorkoutRecommender.Candidate(id: UUID(), dayIndex: $0) }

    @Test func sinSesionesSugiereDiaUno() {
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days.shuffled(), lastCompletedTemplateID: nil) == days[0].id)
    }

    @Test func cicloUnoDosTresCuatroUno() {
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days, lastCompletedTemplateID: days[0].id) == days[1].id)
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days, lastCompletedTemplateID: days[1].id) == days[2].id)
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days, lastCompletedTemplateID: days[2].id) == days[3].id)
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days, lastCompletedTemplateID: days[3].id) == days[0].id)
    }

    @Test func plantillaDesconocidaVuelveAlInicio() {
        #expect(WorkoutRecommender.suggestedTemplateID(templates: days, lastCompletedTemplateID: UUID()) == days[0].id)
        #expect(WorkoutRecommender.suggestedTemplateID(templates: [], lastCompletedTemplateID: nil) == nil)
    }
}

@Suite("Backoff")
struct BackoffPolicyTests {
    @Test func exponencialConTopeYJitter() {
        let policy = BackoffPolicy(baseDelay: 5, maximumDelay: 60, jitterRange: 0.5...1)
        #expect(policy.delay(forFailureCount: 0, randomUnit: 1) == 0)
        #expect(policy.delay(forFailureCount: 1, randomUnit: 1) == 5)
        #expect(policy.delay(forFailureCount: 2, randomUnit: 1) == 10)
        #expect(policy.delay(forFailureCount: 3, randomUnit: 0) == 10)
        #expect(policy.delay(forFailureCount: 10, randomUnit: 1) == 60)
        #expect(policy.delay(forFailureCount: 100, randomUnit: 1) == 60)
    }
}
