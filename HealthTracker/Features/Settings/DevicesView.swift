import SwiftUI

struct DevicesView: View {
    @Environment(AppEnvironment.self) private var app
    @State private var devices: [RemoteDevice] = []
    @State private var isLoading = false
    @State private var message: String?
    @State private var pendingRevocation: RemoteDevice?

    var body: some View {
        List {
            ForEach(devices) { device in
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    HStack {
                        Text(device.name).font(.headline)
                        if device.current {
                            TagLabel(text: String(localized: "ESTE"))
                        }
                        if device.isRevoked {
                            TagLabel(text: String(localized: "REVOCADO"))
                        }
                    }
                    Text(lastSeenText(device))
                        .font(.caption.monospaced())
                        .foregroundStyle(Theme.secondaryText)
                }
                .swipeActions {
                    if !device.isRevoked {
                        Button(role: .destructive) {
                            pendingRevocation = device
                        } label: {
                            Label("Revocar", systemImage: "xmark.shield")
                        }
                    }
                }
            }
            if let message {
                Text(message).foregroundStyle(Theme.accent)
            }
        }
        .overlay {
            if isLoading { ProgressView() }
        }
        .navigationTitle(Text("Dispositivos"))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .confirmationDialog(
            Text("¿Revocar este dispositivo?"),
            isPresented: Binding(get: { pendingRevocation != nil }, set: { if !$0 { pendingRevocation = nil } }),
            titleVisibility: .visible,
            presenting: pendingRevocation
        ) { device in
            Button("Revocar", role: .destructive) {
                Task { await revoke(device) }
            }
        } message: { device in
            Text(device.current
                ? "Este iPhone dejará de sincronizar. Sus datos locales se conservan."
                : "El dispositivo perderá el acceso de inmediato.")
        }
    }

    private func lastSeenText(_ device: RemoteDevice) -> String {
        guard let date = device.lastSeenDate else { return String(localized: "Sin actividad") }
        return String(localized: "Última actividad: \(date.dayAndTimeText)")
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            devices = try await app.sync.devices()
            message = nil
        } catch let error as SyncAPIError {
            message = error.userMessage
        } catch {
            message = error.localizedDescription
        }
    }

    private func revoke(_ device: RemoteDevice) async {
        do {
            try await app.sync.revokeDevice(device.id)
            if app.sync.isLinked {
                await load()
            } else {
                devices = []
                message = String(localized: "Este dispositivo se ha desvinculado.")
            }
        } catch let error as SyncAPIError {
            message = error.userMessage
        } catch {
            message = error.localizedDescription
        }
    }
}
