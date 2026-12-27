import XCTest

/// Runs the calling loop with practice companies: nothing is dialled and voice is off.
final class LoopTests: XCTestCase {
    @MainActor
    func testPracticeLoop() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-uiTest"]
        app.launch()
        app.buttons["Add practice companies"].tap()
        app.buttons["Start calling"].tap()

        XCTAssertTrue(app.staticTexts["Dana Whitlock"].waitForExistence(timeout: 5))
        capture(app, "1-ready")
        app.buttons["Call"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Not interested"].waitForExistence(timeout: 5))
        capture(app, "2-report")

        let field = app.textFields["Or type what happened"].exists
            ? app.textFields["Or type what happened"] : app.textViews["Or type what happened"]
        field.tap()
        field.typeText("Interested. Send an email tomorrow. Follow up next Friday.")
        app.buttons["Save"].tap()

        XCTAssertTrue(app.staticTexts["Rafi Osterman"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Follow-ups"].tap()
        XCTAssertTrue(app.staticTexts["Emails to send"].waitForExistence(timeout: 5))
        capture(app, "3-follow-ups")
        app.tabBars.buttons["Today"].tap()
        XCTAssertTrue(app.staticTexts["Calls made"].waitForExistence(timeout: 5))
        capture(app, "4-today")
        app.tabBars.buttons["List"].tap()
        XCTAssertTrue(app.staticTexts["Bexwick Tooling"].waitForExistence(timeout: 5))
        capture(app, "5-list")
    }

    @MainActor
    private func capture(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
