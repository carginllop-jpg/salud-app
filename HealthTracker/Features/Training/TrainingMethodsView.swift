import SwiftUI

/// Progresión, métodos de intensidad, actividad diaria y distribución semanal del plan original.
struct TrainingMethodsView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var rules: [PlanNote] = []
    @State private var methods: [PlanNote] = []
    @State private var activity: [PlanNote] = []
    @State private var schedule: [PlanNote] = []

    var body: some View {
        List {
            Section {
                ForEach(rules) { note in
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text(note.title).font(.headline)
                        if let body = note.body { Text(body).font(.body) }
                    }
                }
            } header: {
                SectionLabel(text: String(localized: "Doble progresión"), showsDot: true)
            }

            Section {
                ForEach(methods) { note in
                    DisclosureGroup {
                        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                            ForEach(Array(steps(of: note).enumerated()), id: \.offset) { index, step in
                                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.s) {
                                    Text("\(index + 1).")
                                        .font(.caption.monospaced())
                                        .foregroundStyle(Theme.secondaryText)
                                    Text(step).font(.subheadline)
                                }
                            }
                        }
                        .padding(.vertical, Theme.Spacing.xs)
                    } label: {
                        Text(note.title).font(.headline)
                    }
                }
            } header: {
                SectionLabel(text: String(localized: "Métodos"))
            } footer: {
                Text("Jumpset y SST se explican en el plan, pero el documento no los asigna claramente a ningún ejercicio.")
            }

            Section {
                ForEach(activity) { note in
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        HStack {
                            Text(note.title).font(.subheadline.weight(.semibold))
                            Spacer()
                            if let value = note.value {
                                Text(value).font(.monoCallout)
                            }
                        }
                        if let body = note.body {
                            Text(body).font(.footnote).foregroundStyle(Theme.secondaryText)
                        }
                    }
                }
            } header: {
                SectionLabel(text: String(localized: "NEAT y cardio"))
            }

            Section {
                ForEach(schedule) { note in
                    HStack {
                        Text(note.title)
                        Spacer()
                        Text(note.value ?? "")
                            .font(.monoCallout)
                            .foregroundStyle(note.value == "Descanso" ? Theme.secondaryText : Theme.accent)
                    }
                }
            } header: {
                SectionLabel(text: String(localized: "Distribución semanal"))
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(Text("Métodos"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear(perform: load)
    }

    private func steps(of note: PlanNote) -> [String] {
        (note.body ?? "").split(separator: "\n").map(String.init)
    }

    private func load() {
        let repository = app.trainingRepository
        let planKey = profile.trainingPlanKey
        rules = (try? repository.planNotes(planKey: planKey, section: .trainingRule)) ?? []
        methods = (try? repository.planNotes(planKey: planKey, section: .trainingMethod)) ?? []
        activity = (try? repository.planNotes(planKey: planKey, section: .activity)) ?? []
        schedule = (try? repository.planNotes(planKey: planKey, section: .weeklySchedule)) ?? []
    }
}
