import Charts
import SwiftUI

struct ProgressDashboardView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var model: ProgressModel?

    var body: some View {
        Group {
            if let model {
                ProgressDashboardContent(model: model)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .screenBackground()
        .navigationTitle(Text("MEJORA"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            if let model {
                model.load()
                return
            }
            let created = ProgressModel(
                profileID: profile.id,
                progress: app.progressRepository,
                metrics: app.metricsRepository,
                settings: app.settingsRepository
            )
            created.load()
            model = created
        }
        .onChange(of: app.sync.dataVersion) { model?.load() }
    }
}

private struct ProgressDashboardContent: View {
    @Bindable var model: ProgressModel
    @State private var editing: BodyMetricRow?
    @FocusState private var focusedEntry: EntryField?

    private enum EntryField: Hashable {
        case weight, fat
    }

    var body: some View {
        List {
            Section {
                ChipPicker(
                    options: ProgressPeriod.allCases,
                    selection: $model.period,
                    label: \.label,
                    identifierPrefix: "progress.period"
                )
                .listRowSeparator(.hidden)
            }

            bodyEntrySection
            strengthSection
            volumeSection
            muscleGroupSection
            bodyHistorySection
        }
        .listStyle(.insetGrouped)
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Listo") { focusedEntry = nil }
            }
        }
        .sensoryFeedback(.success, trigger: model.savedTrigger)
        .sheet(item: $editing) { row in
            BodyMetricEditor(row: row, model: model)
        }
        .alert(
            Text("Error"),
            isPresented: Binding(get: { model.errorMessage != nil }, set: { if !$0 { model.errorMessage = nil } })
        ) {
            Button("Aceptar", role: .cancel) {}
        } message: {
            Text(model.errorMessage ?? "")
        }
    }

    // MARK: Peso y grasa de hoy

    private var bodyEntrySection: some View {
        Section {
            HStack(spacing: Theme.Spacing.m) {
                entryField(
                    title: String(localized: "Peso (\(model.unit.symbol))"),
                    text: $model.weightText,
                    field: .weight,
                    identifier: "metrics.weight"
                )
                entryField(
                    title: String(localized: "Grasa (%)"),
                    text: $model.fatText,
                    field: .fat,
                    identifier: "metrics.fat"
                )
            }
            Button {
                focusedEntry = nil
                model.saveToday()
            } label: {
                Text("Guardar medición de hoy")
            }
            .buttonStyle(PrimaryButtonStyle())
            .accessibilityIdentifier("metrics.save")
            if let message = model.entryMessage {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(Theme.accent)
            }
            if let latest = model.latestMetric {
                StatBlock(
                    caption: String(localized: "Último peso · \(latest.date.shortDayText)"),
                    value: model.formatter.string(kilograms: latest.weightKg, maxFractionDigits: 1),
                    unit: model.unit.symbol,
                    footnote: model.sealText(kilograms: latest.weightKg).map { "\($0) · \(model.sealFootnote)" }
                )
                .accessibilityIdentifier("metrics.latest")
            }
        } header: {
            SectionLabel(text: String(localized: "Hoy"), showsDot: true)
        } footer: {
            Text("Peso entre 20 y 400 kg. Grasa opcional entre 1 y 75 %.")
        }
    }

    private func entryField(title: String, text: Binding<String>, field: EntryField, identifier: String) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text(title.uppercased())
                .font(.label)
                .foregroundStyle(Theme.secondaryText)
            TextField(title, text: text)
                .keyboardType(.decimalPad)
                .focused($focusedEntry, equals: field)
                .font(.mediumNumber)
                .textFieldStyle(.plain)
                .frame(minHeight: Theme.minimumTapSize)
                .accessibilityLabel(Text(title))
                .accessibilityIdentifier(identifier)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Fuerza

    private var strengthSection: some View {
        Section {
            if model.movements.isEmpty {
                EmptyStateView(
                    title: String(localized: "Sin series completadas"),
                    message: String(localized: "Completa entrenamientos para ver tu evolución en este periodo."),
                    systemImage: "chart.xyaxis.line"
                )
            } else {
                Picker(selection: $model.selectedMovementKey) {
                    ForEach(model.movements) { movement in
                        Text(movement.name).tag(Optional(movement.key))
                    }
                } label: {
                    Text("Ejercicio")
                }
                .accessibilityIdentifier("progress.exercise")

                HStack(alignment: .top) {
                    StatBlock(
                        caption: String(localized: "Mejor peso"),
                        value: model.bestWeightKg.map { model.formatter.string(kilograms: $0, maxFractionDigits: 1) } ?? "—",
                        unit: model.unit.symbol,
                        footnote: model.bestWeightKg.flatMap { model.sealText(kilograms: $0) }
                    )
                    StatBlock(
                        caption: String(localized: "Mejor e1RM"),
                        value: model.bestEstimatedOneRepMax.map { model.formatter.string(kilograms: $0, maxFractionDigits: 1) } ?? "—",
                        unit: model.unit.symbol,
                        footnote: String(localized: "Estimación")
                    )
                }

                if model.strengthPoints.count > 0 {
                    Chart(model.strengthPoints) { point in
                        LineMark(
                            x: .value("Fecha", point.date),
                            y: .value("e1RM", model.unit.fromKilograms(point.value).doubleValue)
                        )
                        .foregroundStyle(Theme.accent)
                        PointMark(
                            x: .value("Fecha", point.date),
                            y: .value("e1RM", model.unit.fromKilograms(point.value).doubleValue)
                        )
                        .foregroundStyle(Theme.accent)
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 200)
                    .accessibilityLabel(Text("Evolución del 1RM estimado"))
                }
            }
        } header: {
            SectionLabel(text: String(localized: "Fuerza · e1RM estimado"))
        } footer: {
            Text("e1RM (Epley) = peso × (1 + reps / 30). Es una estimación; excluye series rest-pause y alternativas por dolor.")
        }
    }

    // MARK: Volumen

    private var volumeSection: some View {
        Section {
            if model.sessionVolumes.isEmpty {
                Text("Sin sesiones en este periodo.")
                    .foregroundStyle(Theme.secondaryText)
            } else {
                Chart(model.sessionVolumes) { point in
                    BarMark(
                        x: .value("Fecha", point.date, unit: .day),
                        y: .value("Volumen", model.unit.fromKilograms(point.value).doubleValue)
                    )
                    .foregroundStyle(Theme.primaryText.opacity(0.8))
                }
                .frame(height: 180)
                .accessibilityLabel(Text("Volumen por sesión"))
            }
        } header: {
            SectionLabel(text: String(localized: "Volumen por sesión"))
        } footer: {
            Text("Volumen = Σ(peso × repeticiones) de las series completadas, en \(model.unit.symbol) × reps.")
        }
    }

    private var muscleGroupSection: some View {
        Section {
            if model.groups.isEmpty {
                Text("Sin datos por grupo muscular.")
                    .foregroundStyle(Theme.secondaryText)
            } else {
                Picker(selection: $model.selectedGroup) {
                    ForEach(model.groups) { group in
                        Text(group.displayName).tag(Optional(group))
                    }
                } label: {
                    Text("Grupo muscular")
                }
                Chart(model.groupWeekly) { point in
                    BarMark(
                        x: .value("Semana", point.date, unit: .weekOfYear),
                        y: .value("Volumen", model.unit.fromKilograms(point.value).doubleValue)
                    )
                    .foregroundStyle(Theme.accent)
                }
                .frame(height: 180)
                .accessibilityLabel(Text("Volumen semanal del grupo muscular"))
            }
        } header: {
            SectionLabel(text: String(localized: "Grupo muscular · volumen semanal"))
        } footer: {
            Text("Por grupo muscular solo se compara volumen; los pesos de ejercicios distintos no se suman como fuerza.")
        }
    }

    // MARK: Historial corporal

    private var bodyHistorySection: some View {
        Section {
            if model.metrics.isEmpty {
                Text("Sin mediciones todavía.")
                    .foregroundStyle(Theme.secondaryText)
                    .accessibilityIdentifier("metrics.empty")
            } else {
                Chart(model.weightPoints) { point in
                    LineMark(x: .value("Fecha", point.date), y: .value("Peso", point.value.doubleValue))
                        .foregroundStyle(Theme.primaryText)
                    PointMark(x: .value("Fecha", point.date), y: .value("Peso", point.value.doubleValue))
                        .foregroundStyle(Theme.primaryText)
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .frame(height: 160)
                .accessibilityLabel(Text("Historial de peso corporal"))

                if !model.fatPoints.isEmpty {
                    Chart(model.fatPoints) { point in
                        LineMark(x: .value("Fecha", point.date), y: .value("Grasa", point.value.doubleValue))
                            .foregroundStyle(Theme.accent)
                        PointMark(x: .value("Fecha", point.date), y: .value("Grasa", point.value.doubleValue))
                            .foregroundStyle(Theme.accent)
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 140)
                    .accessibilityLabel(Text("Historial de grasa corporal"))
                }

                ForEach(model.metrics.reversed()) { row in
                    Button {
                        editing = row
                    } label: {
                        HStack {
                            Text(row.date.shortDayText)
                                .font(.monoCallout)
                            Spacer()
                            Text(model.formatter.stringWithUnit(kilograms: row.weightKg, maxFractionDigits: 1))
                                .font(.monoCallout.weight(.semibold))
                            if let fat = row.bodyFatPercent {
                                Text("\(DecimalDisplay.string(fat, maxFractionDigits: 1)) %")
                                    .font(.monoCallout)
                                    .foregroundStyle(Theme.secondaryText)
                            }
                        }
                        .foregroundStyle(Theme.primaryText)
                    }
                    .accessibilityIdentifier("metrics.row.\(row.day)")
                    .swipeActions {
                        Button(role: .destructive) {
                            model.delete(row)
                        } label: {
                            Label("Borrar", systemImage: "trash")
                        }
                    }
                }
            }
        } header: {
            SectionLabel(text: String(localized: "Peso y grasa corporal"))
        }
    }
}

private struct BodyMetricEditor: View {
    let row: BodyMetricRow
    let model: ProgressModel
    @Environment(\.dismiss) private var dismiss
    @State private var weightText = ""
    @State private var fatText = ""
    @State private var message: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(String(localized: "Peso (\(model.unit.symbol))"), text: $weightText)
                        .keyboardType(.decimalPad)
                        .accessibilityIdentifier("metricEditor.weight")
                    TextField(String(localized: "Grasa (%)"), text: $fatText)
                        .keyboardType(.decimalPad)
                        .accessibilityIdentifier("metricEditor.fat")
                } header: {
                    Text(row.date.shortDayText)
                }
                if let message {
                    Text(message).foregroundStyle(Theme.accent)
                }
                Section {
                    Button("Borrar medición", role: .destructive) {
                        model.delete(row)
                        dismiss()
                    }
                }
            }
            .navigationTitle(Text("Editar medición"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        if model.save(day: row.day, weightText: weightText, fatText: fatText) {
                            dismiss()
                        } else {
                            message = model.entryMessage
                        }
                    }
                }
            }
            .onAppear {
                weightText = model.formatter.editable(kilograms: row.weightKg)
                fatText = row.bodyFatPercent.map { DecimalDisplay.editable($0) } ?? ""
            }
        }
    }
}
