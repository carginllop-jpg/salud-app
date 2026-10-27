import XCTest

/// Las pruebas arrancan con `-ui-testing`: almacén separado y sincronización de red desactivada,
/// equivalente funcional a modo avión (XCUITest no puede activar el modo avión del simulador).
final class HealthTrackerUITests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    private func launch(reset: Bool, extraArguments: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-ui-testing", "-AppleLanguages", "(es)", "-AppleLocale", "es_ES"]
            + (reset ? ["-reset-data"] : [])
            + extraArguments
        app.launch()
        return app
    }

    @MainActor
    private func selectProfile(_ key: String, in app: XCUIApplication) {
        let card = app.buttons["profile.\(key)"]
        XCTAssertTrue(card.waitForExistence(timeout: 5))
        card.tap()
        XCTAssertTrue(app.buttons["home.training"].waitForExistence(timeout: 5))
    }

    @MainActor
    private func type(_ text: String, into identifier: String, in app: XCUIApplication) {
        let field = app.textFields[identifier]
        XCTAssertTrue(field.waitForExistence(timeout: 5), "No existe \(identifier)")
        field.tap()
        field.typeText(text)
    }

    @MainActor
    private func element(containing text: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    @MainActor
    func testPrimerInicioMuestraPerfilesYSeleccionaUno() {
        let app = launch(reset: true)
        XCTAssertTrue(app.buttons["profile.cristian"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["profile.carlos"].exists)
        selectProfile("cristian", in: app)
        XCTAssertTrue(app.buttons["home.diet"].exists)
        XCTAssertTrue(app.buttons["home.progress"].exists)
    }

    @MainActor
    func testRelanzarMantieneElPerfil() {
        var app = launch(reset: true)
        selectProfile("carlos", in: app)
        app.terminate()

        app = launch(reset: false)
        XCTAssertTrue(app.buttons["home.training"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.navigationBars["CARLOS"].exists)
    }

    @MainActor
    func testVolverAlSelector() {
        let app = launch(reset: true)
        selectProfile("cristian", in: app)
        app.buttons["home.switchProfile"].tap()
        XCTAssertTrue(app.buttons["profile.carlos"].waitForExistence(timeout: 5))
    }

    @MainActor
    func testRegistrarSesionCompletaSinRedYVerPesosAnteriores() {
        let app = launch(reset: true)
        selectProfile("cristian", in: app)
        app.buttons["home.training"].tap()

        let dayOne = app.buttons["training.day.1"]
        XCTAssertTrue(dayOne.waitForExistence(timeout: 5))
        XCTAssertTrue(dayOne.label.contains("SUGERIDO"))
        dayOne.tap()

        type("80", into: "set.weight.0.1", in: app)
        type("9", into: "set.reps.0.1", in: app)
        app.buttons["keyboard.done"].tap()
        app.buttons["set.complete.0.1"].tap()

        let finish = app.buttons["workout.finish"]
        for _ in 0..<15 where !(finish.exists && finish.isHittable) {
            app.swipeUp()
        }
        finish.tap()

        let dayTwo = app.buttons["training.day.2"]
        XCTAssertTrue(dayTwo.waitForExistence(timeout: 5))
        XCTAssertTrue(dayTwo.label.contains("SUGERIDO"))
        app.buttons["training.day.1"].tap()
        let previous = app.staticTexts["set.previous.0.1"]
        XCTAssertTrue(previous.waitForExistence(timeout: 5))
        XCTAssertTrue(previous.label.contains("80"))
        XCTAssertTrue(previous.label.contains("9"))
    }

    @MainActor
    func testRegistrarPesoYGrasa() {
        let app = launch(reset: true)
        selectProfile("carlos", in: app)
        app.buttons["home.progress"].tap()

        type("91,4", into: "metrics.weight", in: app)
        type("17", into: "metrics.fat", in: app)
        app.buttons["Listo"].firstMatch.tap()
        app.buttons["metrics.save"].tap()

        XCTAssertTrue(element(containing: "91,4", in: app).waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["metrics.empty"].exists)
    }

    @MainActor
    func testCambiarDePerfilNoMezclaDatos() {
        let app = launch(reset: true)
        selectProfile("carlos", in: app)
        app.buttons["home.progress"].tap()
        type("95", into: "metrics.weight", in: app)
        app.buttons["Listo"].firstMatch.tap()
        app.buttons["metrics.save"].tap()
        XCTAssertTrue(element(containing: "95", in: app).waitForExistence(timeout: 5))

        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.buttons["home.switchProfile"].tap()
        selectProfile("cristian", in: app)
        app.buttons["home.progress"].tap()
        XCTAssertTrue(app.staticTexts["metrics.empty"].waitForExistence(timeout: 5))
    }

    @MainActor
    func testTextoGrandeYVoiceOverBasico() {
        let app = launch(
            reset: true,
            extraArguments: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        )
        let cristian = app.buttons["profile.cristian"]
        XCTAssertTrue(cristian.waitForExistence(timeout: 5))
        XCTAssertTrue(cristian.isHittable)
        XCTAssertTrue(cristian.label.contains("CRISTIAN"))
        cristian.tap()

        for identifier in ["home.training", "home.diet", "home.progress", "home.switchProfile", "home.settings"] {
            let element = app.buttons[identifier]
            XCTAssertTrue(element.waitForExistence(timeout: 5), "Falta \(identifier)")
            XCTAssertFalse(element.label.isEmpty, "\(identifier) sin etiqueta de accesibilidad")
        }
        XCTAssertTrue(app.buttons["home.training"].isHittable)
    }
}
