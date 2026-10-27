import SwiftUI

struct Card<Content: View>: View {
    var highlighted = false
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.Spacing.l)
        .background(
            RoundedRectangle(cornerRadius: Theme.cornerRadius, style: .continuous)
                .fill(Theme.background)
        )
        .overlay(
            RoundedRectangle(cornerRadius: Theme.cornerRadius, style: .continuous)
                .strokeBorder(highlighted ? Theme.accent : Theme.hairline, lineWidth: highlighted ? 1.5 : Theme.borderWidth)
        )
    }
}

struct SectionLabel: View {
    let text: String
    var showsDot = false

    var body: some View {
        HStack(spacing: Theme.Spacing.s) {
            if showsDot {
                Circle()
                    .fill(Theme.accent)
                    .frame(width: 6, height: 6)
                    .accessibilityHidden(true)
            }
            Text(text.uppercased())
                .font(.label)
                .tracking(1.2)
                .foregroundStyle(Theme.secondaryText)
        }
        .accessibilityAddTraits(.isHeader)
    }
}

struct TagLabel: View {
    let text: String
    var filled = false

    var body: some View {
        Text(text.uppercased())
            .font(.label)
            .tracking(1)
            .padding(.horizontal, Theme.Spacing.s)
            .padding(.vertical, Theme.Spacing.xs)
            .foregroundStyle(filled ? Color.white : Theme.accent)
            .background(
                Capsule().fill(filled ? Theme.accent : Color.clear)
            )
            .overlay(
                Capsule().strokeBorder(Theme.accent, lineWidth: 1)
            )
    }
}

/// Acción principal de la pantalla de inicio: título enorme, subtítulo y flecha.
struct ActionTile: View {
    let title: String
    let subtitle: String
    let systemImage: String

    var body: some View {
        Card {
            HStack(alignment: .center, spacing: Theme.Spacing.l) {
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    Text(title)
                        .font(.tileTitle)
                        .foregroundStyle(Theme.primaryText)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(subtitle)
                        .font(.monoCallout)
                        .foregroundStyle(Theme.secondaryText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: Theme.Spacing.s)
                Image(systemName: systemImage)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Theme.accent)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 72)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct StatBlock: View {
    let caption: String
    let value: String
    var unit: String?
    var footnote: String?

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            SectionLabel(text: caption)
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                Text(value)
                    .font(.mediumNumber)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if let unit {
                    Text(unit)
                        .font(.monoCallout)
                        .foregroundStyle(Theme.secondaryText)
                }
            }
            if let footnote {
                Text(footnote)
                    .font(.caption)
                    .foregroundStyle(Theme.secondaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct SyncStatusBadge: View {
    let status: SyncDisplayStatus

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            Circle()
                .fill(color)
                .frame(width: 7, height: 7)
                .accessibilityHidden(true)
            Text(status.label.uppercased())
                .font(.label)
                .foregroundStyle(Theme.secondaryText)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Text("Estado de sincronización: \(status.label)"))
        .accessibilityIdentifier("sync.status")
    }

    private var color: Color {
        switch status {
        case .local: Theme.secondaryText
        case .syncing: Color.orange
        case .synced: Color.green
        case .error: Theme.accent
        }
    }
}

/// Selector horizontal de opciones cortas que se adapta a Dynamic Type mediante desplazamiento.
struct ChipPicker<Option: Hashable & Identifiable>: View {
    let options: [Option]
    @Binding var selection: Option
    let label: (Option) -> String
    var identifierPrefix = "chip"

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.s) {
                ForEach(options) { option in
                    let isSelected = option == selection
                    Button {
                        selection = option
                    } label: {
                        Text(label(option))
                            .font(.label)
                            .tracking(1)
                            .padding(.horizontal, Theme.Spacing.m)
                            .frame(minHeight: Theme.minimumTapSize)
                            .foregroundStyle(isSelected ? Color.white : Theme.primaryText)
                            .background(Capsule().fill(isSelected ? Theme.accent : Color.clear))
                            .overlay(Capsule().strokeBorder(isSelected ? Theme.accent : Theme.hairline, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                    .accessibilityIdentifier("\(identifierPrefix).\(option.id)")
                }
            }
            .padding(.vertical, 2)
        }
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Color.white)
            .background(
                RoundedRectangle(cornerRadius: Theme.cornerRadius, style: .continuous)
                    .fill(isEnabled ? Theme.accent : Theme.secondaryText.opacity(0.4))
            )
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Theme.primaryText)
            .overlay(
                RoundedRectangle(cornerRadius: Theme.cornerRadius, style: .continuous)
                    .strokeBorder(Theme.hairline, lineWidth: Theme.borderWidth)
            )
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

struct EmptyStateView: View {
    let title: String
    let message: String
    let systemImage: String

    var body: some View {
        VStack(spacing: Theme.Spacing.m) {
            Image(systemName: systemImage)
                .font(.largeTitle)
                .foregroundStyle(Theme.secondaryText)
                .accessibilityHidden(true)
            Text(title)
                .font(.headline)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(Theme.secondaryText)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(Theme.Spacing.xl)
        .accessibilityElement(children: .combine)
    }
}

extension View {
    /// Fondo de pantalla puro según el modo del sistema.
    func screenBackground() -> some View {
        background(Theme.background.ignoresSafeArea())
    }
}
