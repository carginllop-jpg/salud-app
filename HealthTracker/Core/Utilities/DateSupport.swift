import Foundation

/// Fechas en la red: ISO 8601 en UTC.
enum WireDate {
    private static let withFraction = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    private static let withoutFraction = Date.ISO8601FormatStyle()

    static func string(_ date: Date) -> String {
        date.formatted(withFraction)
    }

    static func date(_ string: String) -> Date? {
        if let date = try? withFraction.parse(string) { return date }
        return try? withoutFraction.parse(string)
    }
}

/// Día natural local en formato `yyyy-MM-dd`, usado para agrupar métricas corporales.
enum DayKey {
    static func string(for date: Date, calendar: Calendar = .current) -> String {
        let components = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04ld-%02ld-%02ld", components.year ?? 0, components.month ?? 0, components.day ?? 0)
    }

    static func date(from key: String, calendar: Calendar = .current) -> Date? {
        let parts = key.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }
}

extension Date {
    var shortDayText: String {
        formatted(.dateTime.day().month(.abbreviated).year())
    }

    var dayAndTimeText: String {
        formatted(.dateTime.day().month(.abbreviated).hour().minute())
    }
}
