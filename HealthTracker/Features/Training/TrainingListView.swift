import SwiftUI

struct TrainingDayItem: Identifiable, Equatable {
    let id: UUID
    let dayIndex: Int
    let name: String
    let exerciseCount: Int
    let lastCompleted: Date?
    let isSuggested: Bool
    let hasDraft: Bool
}

struct TrainingListView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var items: [TrainingDayItem] = []
    @State private var sessionToOpen: UUID?
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                SectionLabel(text: String(localized: "Entrenamientos"), showsDot: true)
                    .padding(.top, Theme.Spacing.s)
                ForEach(items) { item in
                    Button {
                        open(item)
                    } label: {
                        dayCard(item)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("training.day.\(item.dayIndex)")
                }

                HStack(spacing: Theme.Spacing.m) {
                    NavigationLink(value: AppRoute.trainingHistory) {
                        Label("Historial", systemImage: "clock.arrow.circlepath")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("training.history")
                    NavigationLink(value: AppRoute.trainingMethods) {
                        Label("Métodos", systemImage: "list.bullet.rectangle")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("training.methods")
                }
                .padding(.top, Theme.Spacing.s)
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xl)
        }
        .screenBackground()
        .navigationTitle(Text("ENTRENE"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $sessionToOpen) { sessionID in
            WorkoutSessionView(profile: profile, sessionID: sessionID)
        }
        .onAppear(perform: load)
        .onChange(of: app.sync.dataVersion) { load() }
        .alert(
            Text("No se pudo abrir el entrenamiento"),
            isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
        ) {
            Button("Aceptar", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func dayCard(_ item: TrainingDayItem) -> some View {
        Card(highlighted: item.isSuggested) {
            HStack(alignment: .top) {
                SectionLabel(text: String(localized: "Día \(item.dayIndex)"))
                Spacer()
                if item.isSuggested {
                    TagLabel(text: String(localized: "SUGERIDO"), filled: true)
                        .accessibilityIdentifier("training.suggested")
                }
                if item.hasDraft {
                    TagLabel(text: String(localized: "EN CURSO"))
                }
            }
            Text(item.name)
                .font(.tileTitle)
                .foregroundStyle(Theme.primaryText)
            Text(detailText(item))
                .font(.monoCallout)
                .foregroundStyle(Theme.secondaryText)
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint(item.isSuggested ? Text("Entrenamiento sugerido") : Text(verbatim: ""))
    }

    private func detailText(_ item: TrainingDayItem) -> String {
        let exercises = String(localized: "\(item.exerciseCount) ejercicios")
        guard let last = item.lastCompleted else { return exercises }
        return String(localized: "\(exercises) · último: \(last.shortDayText)")
    }

    private func load() {
        let repository = app.trainingRepository
        do {
            let suggested = try repository.suggestedWorkoutTemplateID(for: profile)
            items = try repository.workoutTemplates(planKey: profile.trainingPlanKey).map { template in
                TrainingDayItem(
                    id: template.id,
                    dayIndex: template.dayIndex,
                    name: template.name,
                    exerciseCount: try repository.exercises(workoutTemplateID: template.id).count,
                    lastCompleted: try repository.lastCompletedSession(
                        profileID: profile.id,
                        workoutTemplateID: template.id
                    )?.finishedAt,
                    isSuggested: template.id == suggested,
                    hasDraft: try repository.draftSession(profileID: profile.id, workoutTemplateID: template.id) != nil
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func open(_ item: TrainingDayItem) {
        do {
            sessionToOpen = try app.trainingRepository.openSession(profileID: profile.id, workoutTemplateID: item.id).id
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
