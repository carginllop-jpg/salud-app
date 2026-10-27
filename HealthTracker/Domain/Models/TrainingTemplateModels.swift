import Foundation
import SwiftData

extension SchemaV1 {
    @Model
    final class WorkoutTemplate {
        @Attribute(.unique) var id: UUID
        var key: String
        var planKey: String
        var dayIndex: Int
        var name: String
        var notes: String?
        var isArchived: Bool
        var seedVersion: Int

        init(id: UUID, key: String, planKey: String, dayIndex: Int, name: String, notes: String?, seedVersion: Int) {
            self.id = id
            self.key = key
            self.planKey = planKey
            self.dayIndex = dayIndex
            self.name = name
            self.notes = notes
            self.isArchived = false
            self.seedVersion = seedVersion
        }

        var title: String { String(localized: "Día \(dayIndex) — \(name)") }
    }

    @Model
    final class ExerciseTemplate {
        @Attribute(.unique) var id: UUID
        var key: String
        /// Identifica el movimiento aunque aparezca en varios días o cambie de nombre.
        var movementKey: String
        var planKey: String
        var workoutTemplateID: UUID
        var name: String
        var muscleGroupRaw: String
        var sortOrder: Int
        var notes: String?
        var painAlternative: String?
        var intensityMethodRaw: String?
        var isArchived: Bool

        init(
            id: UUID,
            key: String,
            movementKey: String,
            planKey: String,
            workoutTemplateID: UUID,
            name: String,
            muscleGroup: MuscleGroup,
            sortOrder: Int,
            notes: String?,
            painAlternative: String?,
            intensityMethod: IntensityMethod?
        ) {
            self.id = id
            self.key = key
            self.movementKey = movementKey
            self.planKey = planKey
            self.workoutTemplateID = workoutTemplateID
            self.name = name
            self.muscleGroupRaw = muscleGroup.rawValue
            self.sortOrder = sortOrder
            self.notes = notes
            self.painAlternative = painAlternative
            self.intensityMethodRaw = intensityMethod?.rawValue
            self.isArchived = false
        }

        var muscleGroup: MuscleGroup { MuscleGroup(rawValue: muscleGroupRaw) ?? .pecho }
        var intensityMethod: IntensityMethod? { intensityMethodRaw.flatMap(IntensityMethod.init(rawValue:)) }
    }

    @Model
    final class SetTarget {
        @Attribute(.unique) var id: UUID
        var exerciseTemplateID: UUID
        var planKey: String
        var setNumber: Int
        var repsMin: Int?
        var repsMax: Int?
        var setTypeRaw: String
        var targetRIR: Int?
        var notes: String?
        var isArchived: Bool

        init(
            id: UUID,
            exerciseTemplateID: UUID,
            planKey: String,
            setNumber: Int,
            repsMin: Int?,
            repsMax: Int?,
            setType: SetType,
            targetRIR: Int?,
            notes: String?
        ) {
            self.id = id
            self.exerciseTemplateID = exerciseTemplateID
            self.planKey = planKey
            self.setNumber = setNumber
            self.repsMin = repsMin
            self.repsMax = repsMax
            self.setTypeRaw = setType.rawValue
            self.targetRIR = targetRIR
            self.notes = notes
            self.isArchived = false
        }

        var setType: SetType { SetType(rawValue: setTypeRaw) ?? .straight }
    }
}
