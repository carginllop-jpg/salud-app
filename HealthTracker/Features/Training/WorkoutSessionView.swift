import SwiftUI

struct WorkoutSessionView: View {
    let profile: UserProfile
    let sessionID: UUID
    @Environment(AppEnvironment.self) private var app
    @State private var model: WorkoutSessionModel?

    var body: some View {
        Group {
            if let model {
                WorkoutSessionContent(model: model)
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .screenBackground()
        .onAppear {
            guard model == nil else { return }
            let unit = (try? app.settingsRepository.settings())?.weightUnit ?? .kg
            let created = WorkoutSessionModel(
                repository: app.trainingRepository,
                profileID: profile.id,
                sessionID: sessionID,
                weightUnit: unit
            )
            created.load()
            model = created
        }
    }
}

private struct WorkoutSessionContent: View {
    let model: WorkoutSessionModel
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focusedField: SetField?

    var body: some View {
        List {
            Section {
                header
            }
            .listRowSeparator(.hidden)

            if let loadError = model.loadError {
                Section {
                    Text(loadError).foregroundStyle(Theme.accent)
                }
            }

            ForEach(model.cards) { card in
                Section {
                    ExerciseHeaderView(card: card) { used in
                        model.setUsedAlternative(used, exerciseID: card.id)
                    }
                    .listRowSeparator(.hidden)
                    ForEach(card.rows) { row in
                        SetRowView(
                            row: row,
                            exerciseID: card.id,
                            exerciseIndex: card.index,
                            unitSymbol: model.unitSymbol,
                            focus: $focusedField,
                            onWeight: { model.updateWeight(exerciseID: card.id, setNumber: row.setNumber, text: $0) },
                            onReps: { model.updateReps(exerciseID: card.id, setNumber: row.setNumber, text: $0) },
                            onRIR: { model.updateRIR(exerciseID: card.id, setNumber: row.setNumber, text: $0) },
                            onToggle: { model.toggleCompleted(exerciseID: card.id, setNumber: row.setNumber) }
                        )
                    }
                }
            }

            Section {
                Button {
                    focusedField = nil
                    if model.finish() {
                        dismiss()
                    }
                } label: {
                    Text(model.isCompleted ? "Guardar y volver" : "Finalizar entrenamiento")
                }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("workout.finish")
                .listRowSeparator(.hidden)
            } footer: {
                Text("Cada cambio se guarda automáticamente en el dispositivo, también sin conexión.")
            }
        }
        .listStyle(.plain)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(model.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Button("Siguiente") { moveFocusForward() }
                    .accessibilityIdentifier("keyboard.next")
                Spacer()
                Button("Listo") { focusedField = nil }
                    .accessibilityIdentifier("keyboard.done")
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: model.completedSetTrigger)
        .sensoryFeedback(.success, trigger: model.finishTrigger)
        .alert(
            Text("Revisa el entrenamiento"),
            isPresented: Binding(get: { model.finishError != nil }, set: { if !$0 { model.finishError = nil } })
        ) {
            Button("Aceptar", role: .cancel) {}
        } message: {
            Text(model.finishError ?? "")
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            HStack {
                SectionLabel(text: model.dateText, showsDot: !model.isCompleted)
                Spacer()
                TagLabel(
                    text: model.isCompleted ? String(localized: "COMPLETADO") : String(localized: "EN CURSO"),
                    filled: !model.isCompleted
                )
            }
            if model.isCompleted {
                Text("Sesión completada: puedes corregirla y los cambios se guardarán.")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
        }
        .padding(.vertical, Theme.Spacing.s)
    }

    private func moveFocusForward() {
        let order = model.fieldOrder
        guard let current = focusedField, let index = order.firstIndex(of: current), index + 1 < order.count else {
            focusedField = nil
            return
        }
        focusedField = order[index + 1]
    }
}

private struct ExerciseHeaderView: View {
    let card: WorkoutSessionModel.ExerciseCard
    let onAlternativeChange: (Bool) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            HStack(alignment: .firstTextBaseline) {
                Text(card.name)
                    .font(.title3.weight(.bold))
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: Theme.Spacing.s)
                if let method = card.methodLabel {
                    TagLabel(text: method)
                }
            }
            Text("\(card.muscleGroup.uppercased()) · \(card.targetSummary)")
                .font(.monoCallout)
                .foregroundStyle(Theme.secondaryText)
            if let notes = card.notes {
                Label(notes, systemImage: "info.circle")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
            if let alternative = card.painAlternative {
                Toggle(isOn: Binding(get: { card.usedAlternative }, set: onAlternativeChange)) {
                    Text("Usar alternativa: \(alternative)")
                        .font(.subheadline)
                }
                .tint(Theme.accent)
                .accessibilityIdentifier("exercise.alternative.\(card.index)")
            }
            if let previous = card.previousSummary {
                Text(previous)
                    .font(.footnote.monospaced())
                    .foregroundStyle(Theme.primaryText)
                    .accessibilityIdentifier("exercise.previous.\(card.index)")
            } else {
                Text("Sin registros anteriores de este perfil.")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
        }
        .padding(.top, Theme.Spacing.m)
    }
}
