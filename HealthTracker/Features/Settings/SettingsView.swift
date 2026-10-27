import SwiftUI

struct SettingsView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app

    @State private var sealText = ""
    @State private var sealMessage: String?
    @State private var unit: WeightUnit = .kg
    @State private var serverText = ""
    @State private var deviceName = String(localized: "iPhone")
    @State private var pairingCodeInput = ""
    @State private var generatedCode: PairingCode?
    @State private var linkedServer: URL?
    @State private var isWorking = false
    @State private var syncMessage: String?
    @State private var confirmUnlink = false
    @State private var seedMessage: String?
    @State private var trainingSeedVersion = 0
    @State private var dietSeedVersion = 0

    var body: some View {
        Form {
            profileSection
            unitsSection
            sealSection
            syncSection
            technicalSection
            if app.configuration.allowsSeedReload {
                developmentSection
            }
        }
        .navigationTitle(Text("Ajustes"))
        .navigationBarTitleDisplayMode(.inline)
        .disabled(isWorking)
        .overlay {
            if isWorking { ProgressView() }
        }
        .onAppear(perform: load)
        .confirmationDialog(
            Text("¿Desvincular este dispositivo?"),
            isPresented: $confirmUnlink,
            titleVisibility: .visible
        ) {
            Button("Desvincular", role: .destructive) {
                run { try await app.sync.unlink() }
            }
        } message: {
            Text("Los datos se quedan en este iPhone; dejarán de sincronizarse.")
        }
    }

    // MARK: Secciones

    private var profileSection: some View {
        Section {
            HStack {
                Text("Perfil activo")
                Spacer()
                Text(profile.displayName).font(.monoCallout)
            }
            Button {
                app.returnToProfileSelection()
            } label: {
                Label("Cambiar de perfil", systemImage: "person.2")
            }
            .accessibilityIdentifier("settings.switchProfile")
        } header: {
            SectionLabel(text: String(localized: "Perfil"))
        }
    }

    private var unitsSection: some View {
        Section {
            Picker(selection: $unit) {
                ForEach(WeightUnit.allCases) { unit in
                    Text(unit.symbol).tag(unit)
                }
            } label: {
                Text("Unidad de peso")
            }
            .pickerStyle(.segmented)
            .onChange(of: unit) { _, newValue in
                try? app.settingsRepository.updateWeightUnit(newValue)
            }
        } header: {
            SectionLabel(text: String(localized: "Unidades"))
        } footer: {
            Text("Internamente todo se guarda en kilogramos.")
        }
    }

    private var sealSection: some View {
        Section {
            HStack {
                Text("1 foca =")
                TextField(String(localized: "kg"), text: $sealText)
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing)
                    .font(.monoBody)
                    .accessibilityIdentifier("settings.sealEquivalent")
                Text("kg").foregroundStyle(Theme.secondaryText)
            }
            Button("Guardar equivalencia") { saveSeal() }
            if let sealMessage {
                Text(sealMessage).font(.footnote).foregroundStyle(Theme.secondaryText)
            }
        } header: {
            SectionLabel(text: String(localized: "Focas · equivalencia recreativa"))
        } footer: {
            Text("El peso de una foca depende de la especie, el sexo y la edad. Es un dato lúdico, no zoológico.")
        }
    }

    private var syncSection: some View {
        Section {
            HStack {
                Text("Estado")
                Spacer()
                SyncStatusBadge(status: app.sync.status)
            }
            if case let .error(message) = app.sync.status {
                Text(message).font(.footnote).foregroundStyle(Theme.accent)
            }
            if !app.sync.isNetworkEnabled {
                Text("La sincronización está desactivada en este modo de ejecución.")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            } else if app.sync.isLinked {
                linkedControls
            } else {
                unlinkedControls
            }
            if let syncMessage {
                Text(syncMessage).font(.footnote).foregroundStyle(Theme.accent)
            }
        } header: {
            SectionLabel(text: String(localized: "Sincronización"))
        } footer: {
            Text("La app funciona sin cuenta ni conexión. La sincronización es eventual: ocurre al abrir la app, tras guardar, al recuperar la red y cuando iOS lo permite en segundo plano.")
        }
    }

    @ViewBuilder
    private var linkedControls: some View {
        if let linkedServer {
            LabeledContent("Servidor", value: linkedServer.host() ?? linkedServer.absoluteString)
        }
        Button {
            run { await app.sync.synchronize(force: true) }
        } label: {
            Label("Sincronizar ahora", systemImage: "arrow.triangle.2.circlepath")
        }
        Button {
            run { generatedCode = try await app.sync.createPairingCode() }
        } label: {
            Label("Generar código de vinculación", systemImage: "qrcode")
        }
        if let generatedCode {
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                Text(generatedCode.code)
                    .font(.bigNumber)
                    .textSelection(.enabled)
                    .accessibilityLabel(Text("Código \(generatedCode.code.map(String.init).joined(separator: " "))"))
                Text("Un solo uso · caduca \(generatedCode.expiresAt.formatted(date: .omitted, time: .shortened))")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
        }
        NavigationLink(value: AppRoute.devices) {
            Label("Dispositivos vinculados", systemImage: "iphone.gen3")
        }
        Button(role: .destructive) {
            confirmUnlink = true
        } label: {
            Label("Desvincular este dispositivo", systemImage: "xmark.circle")
        }
    }

    @ViewBuilder
    private var unlinkedControls: some View {
        TextField(String(localized: "https://tu-worker.workers.dev"), text: $serverText)
            .keyboardType(.URL)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .accessibilityLabel(Text("Dirección del servidor"))
        TextField(String(localized: "Nombre de este dispositivo"), text: $deviceName)
            .accessibilityLabel(Text("Nombre de este dispositivo"))
        Button {
            guard let url = validatedServer() else { return }
            let name = deviceName
            run { try await app.sync.createGroup(serverURL: url, deviceName: name) }
        } label: {
            Label("Crear grupo nuevo", systemImage: "plus.circle")
        }
        TextField(String(localized: "Código de vinculación"), text: $pairingCodeInput)
            .textInputAutocapitalization(.characters)
            .autocorrectionDisabled()
            .font(.monoBody)
        Button {
            guard let url = validatedServer() else { return }
            let code = pairingCodeInput
            let name = deviceName
            run { try await app.sync.joinGroup(serverURL: url, code: code, deviceName: name) }
        } label: {
            Label("Unirse con código", systemImage: "link")
        }
        .disabled(pairingCodeInput.trimmingCharacters(in: .whitespaces).count < 8)
    }

    private var technicalSection: some View {
        Section {
            LabeledContent("Versión", value: appVersion)
            LabeledContent("Plan de entrenamiento", value: "v\(trainingSeedVersion)")
            LabeledContent("Plan de dieta", value: "v\(dietSeedVersion)")
            if let snapshot = app.sync.snapshot {
                LabeledContent("Cambios pendientes", value: "\(snapshot.pendingCount)")
                LabeledContent("Conflictos guardados", value: "\(snapshot.conflictCount)")
                LabeledContent("Cursor", value: "\(snapshot.cursor)")
                LabeledContent("Último intento", value: snapshot.lastAttemptAt?.dayAndTimeText ?? "—")
                LabeledContent("Último éxito", value: snapshot.lastSuccessAt?.dayAndTimeText ?? "—")
                if let code = snapshot.lastErrorCode {
                    LabeledContent("Último error", value: code)
                }
                if let next = snapshot.nextRetryAt {
                    LabeledContent("Próximo reintento", value: next.dayAndTimeText)
                }
            }
        } header: {
            SectionLabel(text: String(localized: "Estado técnico"))
        }
        .font(.monoCallout)
    }

    private var developmentSection: some View {
        Section {
            Button("Recargar semillas") {
                do {
                    try app.reloadSeeds()
                    seedMessage = String(localized: "Semillas recargadas. Los registros no se han modificado.")
                    load()
                } catch {
                    seedMessage = error.localizedDescription
                }
            }
            if let seedMessage {
                Text(seedMessage).font(.footnote)
            }
        } header: {
            SectionLabel(text: String(localized: "Desarrollo"))
        } footer: {
            Text("Solo en compilaciones de desarrollo.")
        }
    }

    // MARK: Acciones

    private var appVersion: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "—"
        let build = info?["CFBundleVersion"] as? String ?? "—"
        return "\(version) (\(build))"
    }

    private func load() {
        if let settings = try? app.settingsRepository.settings() {
            sealText = DecimalDisplay.editable(settings.sealEquivalentKg)
            unit = settings.weightUnit
            trainingSeedVersion = settings.trainingSeedVersion
            dietSeedVersion = settings.dietSeedVersion
        }
        Task {
            await app.sync.refreshSnapshot()
            linkedServer = await app.sync.linkedServerURL()
        }
    }

    private func saveSeal() {
        guard let value = DecimalInput.parse(sealText) else {
            sealMessage = ValidationError.invalidNumber.localizedDescription
            return
        }
        do {
            try app.settingsRepository.updateSealEquivalent(value)
            sealMessage = String(localized: "Guardado.")
        } catch {
            sealMessage = error.localizedDescription
        }
    }

    private func validatedServer() -> URL? {
        guard let url = ServerURLValidator.validate(serverText) else {
            syncMessage = SyncAPIError.invalidServerURL.userMessage
            return nil
        }
        return url
    }

    private func run(_ operation: @escaping @MainActor () async throws -> Void) {
        isWorking = true
        syncMessage = nil
        Task {
            defer { isWorking = false }
            do {
                try await operation()
                linkedServer = await app.sync.linkedServerURL()
            } catch let error as SyncAPIError {
                syncMessage = error.userMessage
            } catch {
                syncMessage = error.localizedDescription
            }
        }
    }
}
