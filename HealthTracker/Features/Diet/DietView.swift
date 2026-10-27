import SwiftUI

struct DietView: View {
    let profile: UserProfile
    @Environment(AppEnvironment.self) private var app
    @State private var model: DietModel?
    @State private var selectedMeal: MealType = .desayuno

    var body: some View {
        Group {
            if let model {
                content(model)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .screenBackground()
        .navigationTitle(Text("COMIDA"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard model == nil else { return }
            let created = DietModel(repository: app.dietRepository, planKey: profile.dietPlanKey)
            created.load()
            model = created
        }
    }

    private func content(_ model: DietModel) -> some View {
        List {
            Section {
                ChipPicker(
                    options: model.meals.map(\.mealType),
                    selection: $selectedMeal,
                    label: { type in model.meals.first { $0.mealType == type }?.name ?? type.rawValue.uppercased() },
                    identifierPrefix: "diet.meal"
                )
                .listRowSeparator(.hidden)
            }

            if let meal = model.meals.first(where: { $0.mealType == selectedMeal }) {
                ForEach(meal.categories) { category in
                    Section {
                        ForEach(Array(category.alternatives.enumerated()), id: \.element.id) { position, alternative in
                            if position > 0 {
                                Text("o")
                                    .font(.label)
                                    .foregroundStyle(Theme.secondaryText)
                                    .listRowSeparator(.hidden)
                                    .accessibilityHidden(true)
                            }
                            alternativeRow(alternative)
                        }
                    } header: {
                        SectionLabel(text: category.title, showsDot: category.id == meal.categories.first?.id)
                    }
                }
                Section {
                    Text("\(meal.name) corresponde a «\(meal.sourceLabel)» del plan original.")
                        .font(.footnote)
                        .foregroundStyle(Theme.secondaryText)
                }
            }

            noteSection(String(localized: "Hidratación y sal"), notes: model.hydration)
            noteSection(String(localized: "Postre"), notes: model.dessert)

            Section {
                ForEach(model.supplements) { note in
                    HStack(alignment: .firstTextBaseline) {
                        Text(note.title).font(.subheadline)
                        Spacer(minLength: Theme.Spacing.s)
                        Text((note.value ?? "").isEmpty ? "—" : note.value ?? "")
                            .font(.monoCallout)
                            .multilineTextAlignment(.trailing)
                    }
                    .accessibilityElement(children: .combine)
                }
            } header: {
                SectionLabel(text: String(localized: "Suplementación · plan original"))
            } footer: {
                if let intro = model.supplementIntro {
                    Text(intro)
                }
            }

            Section {
                ForEach(model.guidelines) { note in
                    Text(note.title).font(.subheadline)
                }
                ForEach(model.notes) { note in
                    Label(note.title, systemImage: "scalemass")
                        .font(.subheadline.weight(.semibold))
                }
            } header: {
                SectionLabel(text: String(localized: "Pautas añadidas"))
            }

            if let disclaimer = model.disclaimer {
                Section {
                    Text(disclaimer)
                        .font(.footnote)
                        .foregroundStyle(Theme.secondaryText)
                }
            }
            if let error = model.loadError {
                Section {
                    Text(error).foregroundStyle(Theme.accent)
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private func alternativeRow(_ alternative: DietAlternativeViewData) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text(alternative.text)
                .font(.body.weight(.medium))
                .fixedSize(horizontal: false, vertical: true)
            ForEach(alternative.details, id: \.self) { detail in
                Text(detail)
                    .font(.footnote)
                    .foregroundStyle(Theme.secondaryText)
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func noteSection(_ title: String, notes: [DietNoteViewData]) -> some View {
        if !notes.isEmpty {
            Section {
                ForEach(notes) { note in
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(note.title).font(.subheadline)
                            Spacer(minLength: Theme.Spacing.s)
                            if let value = note.value {
                                Text(value)
                                    .font(.monoCallout.weight(.semibold))
                                    .multilineTextAlignment(.trailing)
                            }
                        }
                        if let detail = note.detail {
                            Text(detail)
                                .font(.footnote)
                                .foregroundStyle(Theme.secondaryText)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            } header: {
                SectionLabel(text: title)
            }
        }
    }
}
