import SwiftUI

struct HomeView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var trainingSubtitle = ""
    @State private var progressSubtitle = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.l) {
                header

                NavigationLink(value: AppRoute.training) {
                    ActionTile(
                        title: String(localized: "ENTRENE"),
                        subtitle: trainingSubtitle,
                        systemImage: "figure.strengthtraining.traditional"
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("home.training")

                NavigationLink(value: AppRoute.diet) {
                    ActionTile(
                        title: String(localized: "COMIDA"),
                        subtitle: String(localized: "Desayuno · comida · merienda · cena"),
                        systemImage: "fork.knife"
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("home.diet")

                NavigationLink(value: AppRoute.progress) {
                    ActionTile(
                        title: String(localized: "MEJORA"),
                        subtitle: progressSubtitle,
                        systemImage: "chart.line.uptrend.xyaxis"
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("home.progress")
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xl)
        }
        .screenBackground()
        .navigationTitle(profile.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    app.returnToProfileSelection()
                } label: {
                    Label("Perfiles", systemImage: "person.2")
                }
                .accessibilityIdentifier("home.switchProfile")
            }
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: AppRoute.settings) {
                    Label("Ajustes", systemImage: "gearshape")
                }
                .accessibilityIdentifier("home.settings")
            }
        }
        .onAppear(perform: load)
        .onChange(of: app.sync.dataVersion) { load() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            HStack {
                SectionLabel(text: String(localized: "Perfil activo"), showsDot: true)
                Spacer()
                SyncStatusBadge(status: app.sync.status)
            }
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.s) {
                Text(profile.name)
                    .font(.largeTitle.weight(.heavy))
                Text(profile.emoji)
                    .font(.largeTitle)
                    .accessibilityHidden(true)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("home.profileName")
        }
        .padding(.top, Theme.Spacing.m)
    }

    private func load() {
        let training = app.trainingRepository
        if let suggestedID = try? training.suggestedWorkoutTemplateID(for: profile),
           let template = try? training.workoutTemplate(id: suggestedID) {
            trainingSubtitle = String(localized: "Sugerido: \(template.title)")
        } else {
            trainingSubtitle = String(localized: "Registrar entrenamiento")
        }

        let unit = (try? app.settingsRepository.settings())?.weightUnit ?? .kg
        let formatter = WeightFormatter(unit: unit)
        if let latest = (try? app.metricsRepository.metrics(profileID: profile.id))?.last {
            progressSubtitle = String(localized: "Último peso: \(formatter.stringWithUnit(kilograms: latest.weightKg))")
        } else {
            progressSubtitle = String(localized: "Fuerza, volumen y peso corporal")
        }
    }
}
