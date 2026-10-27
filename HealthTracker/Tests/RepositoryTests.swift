import Foundation
import SwiftData
import Testing
@testable import HealthTracker

@Suite("Perfiles")
@MainActor
struct ProfileTests {
    @Test func seleccionPersisteTrasReabrirElAlmacen() throws {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("profile-\(UUID().uuidString).store")
        defer { PersistenceStore.removeStoreFiles(at: url) }

        do {
            let env = try TestEnvironment(location: .file(url))
            #expect(try env.settings.settings().selectedProfileID == nil)
            try env.settings.selectProfile(try env.carlos.id)
        }
        let reopened = try TestEnvironment(location: .file(url))
        #expect(try reopened.settings.settings().selectedProfileID == StableID.profile("carlos"))
        try reopened.settings.selectProfile(nil)
        #expect(try reopened.settings.settings().selectedProfileID == nil)
    }

    @Test func perfilesFijosConEmoji() throws {
        let env = try TestEnvironment()
        let profiles = try env.settings.profiles()
        #expect(profiles.map(\.displayName) == ["CRISTIAN 🐀", "CARLOS 🦭"])
        #expect(Set(profiles.map(\.trainingPlanKey)).count == 1)
    }

    @Test func historialesAisladosEntrePerfiles() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let carlos = try env.carlos
        try env.completeSession(profile: cristian, dayIndex: 1, sets: [(100, 8)])
        try env.metrics.saveMetric(profileID: cristian.id, day: "2026-10-27", weightKg: 82, bodyFatPercent: 14)

        #expect(try env.training.completedSessions(profileID: carlos.id).isEmpty)
        #expect(try env.metrics.metrics(profileID: carlos.id).isEmpty)
        #expect(try env.progress.progressRecords(profileID: carlos.id, since: nil).isEmpty)
        let exercise = try env.firstExercise(dayIndex: 1)
        #expect(try env.training.previousSets(
            profileID: carlos.id,
            exerciseTemplateID: exercise.id,
            usedAlternative: false,
            excludingSessionID: nil
        ).isEmpty)
        #expect(try env.training.suggestedWorkoutTemplateID(for: carlos) == env.template(dayIndex: 1).id)
        #expect(try env.training.suggestedWorkoutTemplateID(for: cristian) == env.template(dayIndex: 2).id)
    }
}

@Suite("Entrenamientos")
@MainActor
struct TrainingRepositoryTests {
    @Test func sugerenciaSigueLaUltimaSesionCompletada() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        #expect(try env.training.suggestedWorkoutTemplateID(for: cristian) == env.template(dayIndex: 1).id)
        for (completedDay, expectedNext) in [(1, 2), (2, 3), (3, 4), (4, 1)] {
            try env.completeSession(profile: cristian, dayIndex: completedDay, sets: [(50, 10)])
            #expect(try env.training.suggestedWorkoutTemplateID(for: cristian) == env.template(dayIndex: expectedNext).id)
        }
        // Entrenar un día fuera de orden mueve la sugerencia a partir de ese día.
        try env.completeSession(profile: cristian, dayIndex: 3, sets: [(50, 10)])
        #expect(try env.training.suggestedWorkoutTemplateID(for: cristian) == env.template(dayIndex: 4).id)
    }

    @Test func ultimosPesosPorSerieDeLaSesionMasReciente() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let exercise = try env.firstExercise(dayIndex: 1)
        try env.completeSession(profile: cristian, dayIndex: 1, sets: [(70, 9), (65, 12), (65, 11)])
        try env.completeSession(profile: cristian, dayIndex: 1, sets: [(Decimal(string: "72.5")!, 8), (67, 10), (66, 10)])

        let next = try env.training.openSession(profileID: cristian.id, workoutTemplateID: env.template(dayIndex: 1).id)
        let previous = try env.training.previousSets(
            profileID: cristian.id,
            exerciseTemplateID: exercise.id,
            usedAlternative: false,
            excludingSessionID: next.id
        )
        #expect(previous.map(\.setNumber) == [1, 2, 3])
        #expect(previous.map(\.weightKg) == [Decimal(string: "72.5"), 67, 66])
        #expect(previous.map(\.reps) == [8, 10, 10])
    }

    @Test func borradorSeRecuperaYGuardaSinRed() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let templateID = try env.template(dayIndex: 2).id
        let exercise = try #require(try env.training.exercises(workoutTemplateID: templateID).first)
        let session = try env.training.openSession(profileID: cristian.id, workoutTemplateID: templateID)
        try env.training.saveSet(
            SetEntry(weightKg: Decimal(string: "42.5"), reps: 13, rir: 2, completed: false),
            setNumber: 1,
            exerciseTemplateID: exercise.id,
            in: session
        )

        let reopened = try env.training.openSession(profileID: cristian.id, workoutTemplateID: templateID)
        #expect(reopened.id == session.id)
        let fresh = ModelContext(env.container)
        let sessionID = session.id
        let stored = try fresh.fetch(FetchDescriptor<SetLog>(predicate: #Predicate { $0.sessionID == sessionID }))
        #expect(stored.count == 1)
        #expect(stored.first?.weightKg == Decimal(string: "42.5"))
        #expect(stored.first?.rir == 2)
        #expect(try env.outboxEntries().contains { $0.entityRaw == SyncEntity.setLog.rawValue })
    }

    @Test func finalizarValidaSeriesCompletadas() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let templateID = try env.template(dayIndex: 1).id
        let exercise = try env.firstExercise(dayIndex: 1)
        let session = try env.training.openSession(profileID: cristian.id, workoutTemplateID: templateID)
        #expect(throws: ValidationError.noCompletedSets) { try env.training.finish(session) }

        try env.training.saveSet(
            SetEntry(weightKg: nil, reps: 10, rir: nil, completed: true),
            setNumber: 1,
            exerciseTemplateID: exercise.id,
            in: session
        )
        #expect(throws: ValidationError.incompleteCompletedSet(exercise: exercise.name, setNumber: 1)) {
            try env.training.finish(session)
        }

        try env.training.saveSet(
            SetEntry(weightKg: 60, reps: 10, rir: nil, completed: true),
            setNumber: 1,
            exerciseTemplateID: exercise.id,
            in: session
        )
        try env.training.finish(session)
        #expect(session.status == .completed)
        #expect(session.finishedAt != nil)
    }

    @Test func rechazaValoresFueraDeRango() throws {
        let env = try TestEnvironment()
        let session = try env.training.openSession(profileID: try env.cristian.id, workoutTemplateID: env.template(dayIndex: 1).id)
        let exerciseID = try env.firstExercise(dayIndex: 1).id
        #expect(throws: ValidationError.liftedWeightOutOfRange) {
            try env.training.saveSet(SetEntry(weightKg: 1001, reps: 5, rir: nil, completed: false), setNumber: 1, exerciseTemplateID: exerciseID, in: session)
        }
        #expect(throws: ValidationError.repsOutOfRange) {
            try env.training.saveSet(SetEntry(weightKg: 50, reps: 101, rir: nil, completed: false), setNumber: 1, exerciseTemplateID: exerciseID, in: session)
        }
    }

    @Test func corregirYBorrarSesionHistorica() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let session = try env.completeSession(profile: cristian, dayIndex: 1, sets: [(80, 9)])
        let exercise = try env.firstExercise(dayIndex: 1)
        try env.training.saveSet(
            SetEntry(weightKg: 85, reps: 9, rir: nil, completed: true),
            setNumber: 1,
            exerciseTemplateID: exercise.id,
            in: session
        )
        try env.training.finish(session)
        #expect(try env.training.setLogs(sessionID: session.id).first?.weightKg == 85)

        try env.training.deleteSession(session)
        #expect(try env.training.completedSessions(profileID: cristian.id).isEmpty)
        #expect(try env.training.suggestedWorkoutTemplateID(for: cristian) == env.template(dayIndex: 1).id)
        let tombstones = try env.outboxEntries().filter(\.isTombstone)
        #expect(Set(tombstones.map(\.entityRaw)) == ["workoutSession", "exerciseLog", "setLog"])
    }

    @Test func alternativaPorDolorNoMezclaPesos() throws {
        let env = try TestEnvironment()
        let cristian = try env.cristian
        let templateID = try env.template(dayIndex: 1).id
        let press = try #require(try env.training.exercises(workoutTemplateID: templateID).first { $0.painAlternative != nil })
        let session = try env.training.openSession(profileID: cristian.id, workoutTemplateID: templateID)
        try env.training.setUsedAlternative(true, exerciseTemplateID: press.id, in: session)
        try env.training.saveSet(SetEntry(weightKg: 40, reps: 10, rir: nil, completed: true), setNumber: 1, exerciseTemplateID: press.id, in: session)
        try env.training.finish(session)

        #expect(try env.training.previousSets(profileID: cristian.id, exerciseTemplateID: press.id, usedAlternative: false, excludingSessionID: nil).isEmpty)
        #expect(try env.training.previousSets(profileID: cristian.id, exerciseTemplateID: press.id, usedAlternative: true, excludingSessionID: nil).count == 1)
        let records = try env.progress.progressRecords(profileID: cristian.id, since: nil)
        #expect(ProgressCalculator.strengthSeries(records, movementKey: press.movementKey).isEmpty)
    }
}

@Suite("Métricas corporales")
@MainActor
struct MetricsRepositoryTests {
    @Test func unaMetricaPorDiaYEdicion() throws {
        let env = try TestEnvironment()
        let carlos = try env.carlos
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: Decimal(string: "90.4")!, bodyFatPercent: nil)
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: 18)
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-28", weightKg: Decimal(string: "89.8")!, bodyFatPercent: nil)

        let metrics = try env.metrics.metrics(profileID: carlos.id)
        #expect(metrics.map(\.day) == ["2026-10-27", "2026-10-28"])
        #expect(metrics.first?.weightKg == 90)
        #expect(metrics.first?.bodyFatPercent == 18)
    }

    @Test func validaRangosYBorraConTombstone() throws {
        let env = try TestEnvironment()
        let carlos = try env.carlos
        #expect(throws: ValidationError.bodyWeightOutOfRange) {
            try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 19, bodyFatPercent: nil)
        }
        #expect(throws: ValidationError.bodyFatOutOfRange) {
            try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 80, bodyFatPercent: 76)
        }
        let metric = try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 80, bodyFatPercent: nil)
        try env.metrics.deleteMetric(metric)
        #expect(try env.metrics.metrics(profileID: carlos.id).isEmpty)
        #expect(try env.outboxEntries().last?.isTombstone == true)

        let restored = try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 81, bodyFatPercent: nil)
        #expect(restored.id == metric.id)
        #expect(restored.deletedAt == nil)
    }

    @Test func focasDesdeAjustes() throws {
        let env = try TestEnvironment()
        #expect(try env.settings.settings().sealEquivalentKg == 100)
        try env.settings.updateSealEquivalent(250)
        let settings = try env.settings.settings()
        #expect(SealFormatter.string(kilograms: 500, sealEquivalentKg: settings.sealEquivalentKg) != nil)
        #expect(ProgressMath.seals(fromKilograms: 500, sealEquivalentKg: settings.sealEquivalentKg) == 2)
        #expect(throws: ValidationError.sealEquivalentOutOfRange) { try env.settings.updateSealEquivalent(0) }
        #expect(try env.outboxEntries().contains { $0.entityRaw == SyncEntity.preferences.rawValue })
    }
}
