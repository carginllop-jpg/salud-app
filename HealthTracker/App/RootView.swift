import SwiftUI

enum AppRoute: Hashable {
    case training
    case workoutSession(UUID)
    case trainingHistory
    case trainingMethods
    case diet
    case progress
    case settings
    case devices
}

struct RootView: View {
    @Environment(AppEnvironment.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Group {
            if let message = app.startupError {
                StartupErrorView(message: message)
            } else if let profile = app.selectedProfile {
                MainFlowView(profile: profile)
                    .id(profile.id)
                    .transition(.opacity)
            } else {
                ProfileSelectionView()
                    .transition(.opacity)
            }
        }
        .animation(Motion.standard(reduceMotion: reduceMotion), value: app.selectedProfile?.id)
        .screenBackground()
        .tint(Theme.accent)
        .onChange(of: scenePhase) { _, phase in
            app.handleScenePhase(phase)
        }
        .task {
            app.sync.start()
        }
    }
}

struct MainFlowView: View {
    let profile: UserProfile
    @State private var path: [AppRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            HomeView(profile: profile)
                .navigationDestination(for: AppRoute.self) { route in
                    destination(for: route)
                }
        }
    }

    @ViewBuilder
    private func destination(for route: AppRoute) -> some View {
        switch route {
        case .training:
            TrainingListView(profile: profile)
        case let .workoutSession(sessionID):
            WorkoutSessionView(profile: profile, sessionID: sessionID)
        case .trainingHistory:
            SessionHistoryView(profile: profile)
        case .trainingMethods:
            TrainingMethodsView(profile: profile)
        case .diet:
            DietView(profile: profile)
        case .progress:
            ProgressDashboardView(profile: profile)
        case .settings:
            SettingsView(profile: profile)
        case .devices:
            DevicesView()
        }
    }
}

struct StartupErrorView: View {
    let message: String

    var body: some View {
        VStack(spacing: Theme.Spacing.l) {
            Image(systemName: "exclamationmark.triangle")
                .font(.largeTitle)
                .foregroundStyle(Theme.accent)
                .accessibilityHidden(true)
            Text("No se pudo iniciar")
                .font(.title2.weight(.bold))
            Text(message)
                .font(.body)
                .foregroundStyle(Theme.secondaryText)
                .multilineTextAlignment(.center)
        }
        .padding(Theme.Spacing.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
