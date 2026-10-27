import SwiftUI

struct SessionHistoryView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var rows: [Row] = []
    @State private var pendingDeletion: Row?
    @State private var errorMessage: String?

    struct Row: Identifiable, Equatable {
        let id: UUID
        let title: String
        let date: Date
        let completedSets: Int
        let volumeText: String
    }

    var body: some View {
        List {
            if rows.isEmpty {
                EmptyStateView(
                    title: String(localized: "Sin sesiones completadas"),
                    message: String(localized: "Las sesiones finalizadas de este perfil aparecerán aquí."),
                    systemImage: "clock"
                )
                .listRowSeparator(.hidden)
            }
            ForEach(rows) { row in
                NavigationLink(value: AppRoute.workoutSession(row.id)) {
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text(row.title).font(.headline)
                        Text(row.date.dayAndTimeText)
                            .font(.monoCallout)
                            .foregroundStyle(Theme.secondaryText)
                        Text("\(row.completedSets) series · volumen \(row.volumeText)")
                            .font(.caption.monospaced())
                            .foregroundStyle(Theme.secondaryText)
                    }
                    .padding(.vertical, Theme.Spacing.xs)
                }
                .swipeActions {
                    Button(role: .destructive) {
                        pendingDeletion = row
                    } label: {
                        Label("Borrar", systemImage: "trash")
                    }
                }
            }
        }
        .listStyle(.plain)
        .screenBackground()
        .navigationTitle(Text("Historial"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear(perform: load)
        .onChange(of: app.sync.dataVersion) { load() }
        .confirmationDialog(
            Text("¿Borrar esta sesión?"),
            isPresented: Binding(get: { pendingDeletion != nil }, set: { if !$0 { pendingDeletion = nil } }),
            titleVisibility: .visible,
            presenting: pendingDeletion
        ) { row in
            Button("Borrar sesión", role: .destructive) { delete(row) }
        } message: { _ in
            Text("Se borrará en todos los dispositivos vinculados.")
        }
        .alert(
            Text("Error"),
            isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
        ) {
            Button("Aceptar", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func load() {
        let repository = app.trainingRepository
        let unit = (try? app.settingsRepository.settings())?.weightUnit ?? .kg
        let formatter = WeightFormatter(unit: unit)
        do {
            rows = try repository.completedSessions(profileID: profile.id).map { session in
                let sets = try repository.setLogs(sessionID: session.id).filter(\.completed)
                let samples = sets.compactMap { set in
                    set.weightKg.flatMap { weight in set.reps.map { SetSample(weightKg: weight, reps: $0) } }
                }
                return Row(
                    id: session.id,
                    title: try repository.workoutTemplate(id: session.workoutTemplateID)?.title ?? "—",
                    date: session.date,
                    completedSets: sets.count,
                    volumeText: formatter.stringWithUnit(kilograms: ProgressMath.volume(samples), maxFractionDigits: 0)
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func delete(_ row: Row) {
        do {
            if let session = try app.trainingRepository.session(id: row.id) {
                try app.trainingRepository.deleteSession(session)
            }
            load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
