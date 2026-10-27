import Foundation
import SwiftData
import Testing
@testable import HealthTracker

@Suite("Outbox")
@MainActor
struct OutboxTests {
    @Test func coalesceCambiosNoEnviados() throws {
        let env = try TestEnvironment()
        let carlos = try env.carlos
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 91, bodyFatPercent: nil)
        let entries = try env.outboxEntries()
        #expect(entries.count == 1)
        let payload = try SyncCodec.decode(BodyMetricPayload.self, from: try #require(entries.first).payload)
        #expect(payload.weightKg == "91")
        #expect(payload.bodyFatPercent == nil)
    }

    @Test func payloadIncluyeNullsExplicitos() throws {
        let env = try TestEnvironment()
        try env.metrics.saveMetric(profileID: try env.carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        let data = try #require(try env.outboxEntries().first).payload
        let object = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(object.keys.contains("bodyFatPercent"))
        #expect(object["bodyFatPercent"] is NSNull)
    }

    @Test func entradaSelladaNoSeModificaYSeCreaOtra() async throws {
        let env = try TestEnvironment()
        let carlos = try env.carlos
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        let store = SyncStore(modelContext: env.context)
        let batch = try store.prepareBatch(limit: 10, now: env.clock.now)
        #expect(batch.count == 1)
        env.clock.advance(by: 1)
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 92, bodyFatPercent: nil)

        let entries = try env.outboxEntries()
        #expect(entries.count == 2)
        #expect(entries[0].sealedAt != nil)
        #expect(entries[0].idempotencyKey == batch[0].request.idempotencyKey)
        #expect(try SyncCodec.decode(BodyMetricPayload.self, from: entries[0].payload).weightKg == "90")
        #expect(entries[1].sealedAt == nil)

        // Solo se envía una entrada por registro a la vez, la más antigua.
        let retry = try store.prepareBatch(limit: 10, now: env.clock.now)
        #expect(retry.map(\.request.idempotencyKey) == [batch[0].request.idempotencyKey])
    }
}

@Suite("Motor de sincronización")
@MainActor
struct SyncEngineTests {
    private func linkedEngine(_ env: TestEnvironment, server: FakeSyncServer) -> SyncEngine {
        env.makeEngine(server: server, credentials: InMemoryCredentialStore(initial: .test()))
    }

    @Test func sinVinculoNoHaceNada() async throws {
        let env = try TestEnvironment()
        let engine = env.makeEngine(server: FakeSyncServer(), credentials: InMemoryCredentialStore())
        #expect(await engine.synchronize() == .notLinked)
    }

    @Test func pushVaciaLaOutboxYGuardaRevision() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let engine = linkedEngine(env, server: server)
        let metric = try env.metrics.saveMetric(profileID: try env.carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: 15)

        #expect(await engine.synchronize() == .succeeded(changedLocalData: false))
        #expect(try env.outboxEntries().isEmpty)
        #expect(metric.serverRevision == 1)
        #expect(await server.record(metric.id)?.revision == 1)
    }

    @Test func respuestaPerdidaReintentaConLaMismaClaveSinDuplicar() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let engine = linkedEngine(env, server: server)
        let metric = try env.metrics.saveMetric(profileID: try env.carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        await server.loseNextPushResponse()

        let first = await engine.synchronize()
        guard case let .failed(error, nextRetryAt) = first else {
            Issue.record("Se esperaba un fallo, llegó \(first)")
            return
        }
        #expect(error == .offline)
        #expect(nextRetryAt == env.clock.now.addingTimeInterval(10))
        #expect(try env.outboxEntries().count == 1)

        // Sin forzar, el backoff aplaza el siguiente intento.
        #expect(await engine.synchronize() == .deferred(until: nextRetryAt))

        env.clock.advance(by: 11)
        #expect(await engine.synchronize() == .succeeded(changedLocalData: false))
        let keys = await server.pushedMutations.map(\.idempotencyKey)
        #expect(keys.count == 2)
        #expect(Set(keys).count == 1)
        #expect(await server.record(metric.id)?.revision == 1)
        #expect(try env.outboxEntries().isEmpty)
    }

    @Test func conflictoAplicaServidorYGuardaCopiaLocal() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let engine = linkedEngine(env, server: server)
        let carlos = try env.carlos
        let metric = try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        _ = await engine.synchronize()

        var remote = metric.makePayload()
        remote.weightKg = "88"
        await server.remoteWrite(entity: .bodyMetric, id: metric.id, payload: try JSONValue(data: SyncCodec.encode(remote)))
        try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 95, bodyFatPercent: nil)

        #expect(await engine.synchronize() == .succeeded(changedLocalData: true))
        #expect(metric.weightKg == 88)
        #expect(metric.serverRevision == 2)
        #expect(try env.outboxEntries().isEmpty)
        let conflicts = try env.context.fetch(FetchDescriptor<SyncConflict>())
        #expect(conflicts.count == 1)
        let local = try SyncCodec.decode(BodyMetricPayload.self, from: try #require(conflicts.first?.localPayload))
        #expect(local.weightKg == "95")
    }

    @Test func tombstoneRemotoBorraLocalmente() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let engine = linkedEngine(env, server: server)
        let carlos = try env.carlos
        let metric = try env.metrics.saveMetric(profileID: carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)
        _ = await engine.synchronize()

        await server.remoteWrite(
            entity: .bodyMetric,
            id: metric.id,
            payload: try JSONValue(data: SyncCodec.encode(metric.makePayload())),
            deleted: true
        )
        #expect(await engine.synchronize() == .succeeded(changedLocalData: true))
        #expect(metric.deletedAt != nil)
        #expect(try env.metrics.metrics(profileID: carlos.id).isEmpty)
    }

    @Test func dosDispositivosConvergenSinDuplicados() async throws {
        let server = FakeSyncServer()
        let phoneA = try TestEnvironment()
        let phoneB = try TestEnvironment()
        let engineA = linkedEngine(phoneA, server: server)
        let engineB = linkedEngine(phoneB, server: server)

        let cristianA = try phoneA.cristian
        try phoneA.completeSession(profile: cristianA, dayIndex: 1, sets: [(80, 9), (75, 11)])
        try phoneB.metrics.saveMetric(profileID: try phoneB.carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)

        _ = await engineA.synchronize()
        _ = await engineB.synchronize()
        _ = await engineA.synchronize()
        _ = await engineB.synchronize()

        for env in [phoneA, phoneB] {
            #expect(try env.training.completedSessions(profileID: try env.cristian.id).count == 1)
            #expect(try env.metrics.metrics(profileID: try env.carlos.id).count == 1)
            #expect(try env.context.fetchCount(FetchDescriptor<SetLog>()) == 2)
            #expect(try env.outboxEntries().isEmpty)
        }
        let exerciseB = try phoneB.firstExercise(dayIndex: 1)
        let nextOnB = try phoneB.training.openSession(
            profileID: try phoneB.cristian.id,
            workoutTemplateID: phoneB.template(dayIndex: 1).id
        )
        let previousOnB = try phoneB.training.previousSets(
            profileID: try phoneB.cristian.id,
            exerciseTemplateID: exerciseB.id,
            usedAlternative: false,
            excludingSessionID: nextOnB.id
        )
        #expect(previousOnB.map(\.weightKg) == [80, 75])
        #expect(try phoneB.training.suggestedWorkoutTemplateID(for: try phoneB.cristian) == phoneB.template(dayIndex: 2).id)
    }

    @Test func errorDeServidorNoBloqueaElGuardadoLocal() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let engine = linkedEngine(env, server: server)
        await server.failNextRequests(with: [.server(status: 503, code: "service_unavailable", retryAfter: 120)])
        try env.metrics.saveMetric(profileID: try env.carlos.id, day: "2026-10-27", weightKg: 90, bodyFatPercent: nil)

        let outcome = await engine.synchronize()
        guard case let .failed(_, nextRetryAt) = outcome else {
            Issue.record("Se esperaba un fallo, llegó \(outcome)")
            return
        }
        #expect(nextRetryAt == env.clock.now.addingTimeInterval(120))
        try env.metrics.saveMetric(profileID: try env.carlos.id, day: "2026-10-28", weightKg: 89, bodyFatPercent: nil)
        #expect(try env.metrics.metrics(profileID: try env.carlos.id).count == 2)
        #expect(await engine.synchronize(force: true) == .succeeded(changedLocalData: false))
        #expect(try env.outboxEntries().isEmpty)
    }

    @Test func unirseAUnGrupoReenviaTodoLoLocal() async throws {
        let env = try TestEnvironment()
        let server = FakeSyncServer()
        let credentials = InMemoryCredentialStore()
        let engine = env.makeEngine(server: server, credentials: credentials)
        try env.completeSession(profile: try env.cristian, dayIndex: 2, sets: [(40, 12)])
        try env.settings.updateSealEquivalent(150)

        try await engine.joinGroup(serverURL: URL(string: "https://sync.example.test")!, code: "ABCD-EFGH", deviceName: "iPhone")
        #expect(await engine.synchronize() == .succeeded(changedLocalData: false))
        // Sesión + registro de ejercicio + serie + preferencias compartidas.
        #expect(await server.recordCount() == 4)
        #expect(await server.record(StableID.sharedPreferences)?.entity == "preferences")

        try await engine.unlink()
        #expect(try credentials.load() == nil)
        #expect(await engine.synchronize() == .notLinked)
        #expect(try env.training.completedSessions(profileID: try env.cristian.id).count == 1)
    }
}
