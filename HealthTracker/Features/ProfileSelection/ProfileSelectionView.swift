import SwiftUI

struct ProfileSelectionView: View {
    @Environment(AppEnvironment.self) private var app
    @State private var profiles: [UserProfile] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                    SectionLabel(text: String(localized: "Perfil"), showsDot: true)
                    Text("¿Quién entrena hoy?")
                        .font(.largeTitle.weight(.heavy))
                        .accessibilityAddTraits(.isHeader)
                }
                .padding(.top, Theme.Spacing.xxl)

                VStack(spacing: Theme.Spacing.m) {
                    ForEach(profiles) { profile in
                        Button {
                            app.select(profile)
                        } label: {
                            Card {
                                HStack(spacing: Theme.Spacing.l) {
                                    Text(profile.emoji)
                                        .font(.largeTitle)
                                        .accessibilityHidden(true)
                                    Text(profile.name)
                                        .font(.tileTitle)
                                        .foregroundStyle(Theme.primaryText)
                                        .lineLimit(1)
                                        .minimumScaleFactor(0.7)
                                    Spacer(minLength: Theme.Spacing.s)
                                    Image(systemName: "arrow.right")
                                        .font(.title3.weight(.semibold))
                                        .foregroundStyle(Theme.accent)
                                        .accessibilityHidden(true)
                                }
                                .frame(minHeight: 64)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(Text(profile.displayName))
                        .accessibilityHint(Text("Abre los datos de este perfil"))
                        .accessibilityIdentifier("profile.\(profile.key)")
                    }
                }

                Text("Cada perfil guarda sus entrenamientos y métricas por separado.")
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xl)
        }
        .screenBackground()
        .onAppear {
            profiles = (try? app.settingsRepository.profiles()) ?? []
        }
    }
}
