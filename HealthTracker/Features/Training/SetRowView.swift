import SwiftUI
import UIKit

struct SetRowView: View {
    let row: WorkoutSessionModel.SetRow
    let exerciseID: UUID
    let exerciseIndex: Int
    let unitSymbol: String
    var focus: FocusState<SetField?>.Binding
    let onWeight: (String) -> Void
    let onReps: (String) -> Void
    let onRIR: (String) -> Void
    let onToggle: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            let layout = dynamicTypeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: Theme.Spacing.s))
                : AnyLayout(HStackLayout(alignment: .center, spacing: 6))
            layout {
                setLabel
                numberField(
                    prompt: unitSymbol,
                    text: row.weightText,
                    keyboard: .decimalPad,
                    field: .weight(exerciseID: exerciseID, setNumber: row.setNumber),
                    accessibilityLabel: String(localized: "Peso, serie \(row.setNumber), en \(unitSymbol)"),
                    identifier: "set.weight.\(exerciseIndex).\(row.setNumber)",
                    onChange: onWeight
                )
                .layoutPriority(1)
                numberField(
                    prompt: String(localized: "reps"),
                    text: row.repsText,
                    keyboard: .numberPad,
                    field: .reps(exerciseID: exerciseID, setNumber: row.setNumber),
                    accessibilityLabel: String(localized: "Repeticiones, serie \(row.setNumber)"),
                    identifier: "set.reps.\(exerciseIndex).\(row.setNumber)",
                    onChange: onReps
                )
                numberField(
                    prompt: row.targetRIR.map { String(localized: "RIR \($0)") } ?? String(localized: "RIR"),
                    text: row.rirText,
                    keyboard: .numberPad,
                    field: .rir(exerciseID: exerciseID, setNumber: row.setNumber),
                    accessibilityLabel: String(localized: "RIR opcional, serie \(row.setNumber)"),
                    identifier: "set.rir.\(exerciseIndex).\(row.setNumber)",
                    onChange: onRIR
                )
                completeButton
            }
            if let previous = row.previousText {
                Text("Anterior: \(previous)")
                    .font(.caption.monospaced())
                    .foregroundStyle(Theme.secondaryText)
                    .accessibilityIdentifier("set.previous.\(exerciseIndex).\(row.setNumber)")
            }
            if let error = row.errorMessage {
                Text(error)
                    .font(.caption)
                    .foregroundStyle(Theme.accent)
            }
        }
        .padding(.vertical, Theme.Spacing.xs)
    }

    private var setLabel: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("S\(row.setNumber)")
                .font(.headline.monospaced())
            Text(row.targetLabel)
                .font(.caption.monospaced())
                .foregroundStyle(row.isRestPause ? Theme.accent : Theme.secondaryText)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(minWidth: 48, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Text("Serie \(row.setNumber), objetivo \(row.targetLabel)"))
    }

    private var completeButton: some View {
        Button(action: onToggle) {
            Image(systemName: row.completed ? "checkmark.circle.fill" : "circle")
                .font(.title2)
                .foregroundStyle(row.completed ? Theme.accent : Theme.secondaryText)
                .frame(width: Theme.minimumTapSize, height: Theme.minimumTapSize)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("Serie \(row.setNumber) completada"))
        .accessibilityValue(row.completed ? Text("Sí") : Text("No"))
        .accessibilityAddTraits(row.completed ? .isSelected : [])
        .accessibilityIdentifier("set.complete.\(exerciseIndex).\(row.setNumber)")
    }

    private func numberField(
        prompt: String,
        text: String,
        keyboard: UIKeyboardType,
        field: SetField,
        accessibilityLabel: String,
        identifier: String,
        onChange: @escaping (String) -> Void
    ) -> some View {
        TextField(prompt, text: Binding(get: { text }, set: onChange))
            .keyboardType(keyboard)
            .focused(focus, equals: field)
            .font(.monoBody)
            .multilineTextAlignment(.center)
            .textFieldStyle(.plain)
            .frame(minWidth: 44, maxWidth: .infinity, minHeight: Theme.minimumTapSize)
            .background(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .strokeBorder(focus.wrappedValue == field ? Theme.accent : Theme.hairline, lineWidth: 1)
            )
            .accessibilityLabel(Text(accessibilityLabel))
            .accessibilityIdentifier(identifier)
    }
}
