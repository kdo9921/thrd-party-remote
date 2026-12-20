import Foundation

// Use the same macOS app language for AppKit, WebKit and generated playing tips.
enum AppLanguage {
    static let code = Bundle.main.preferredLocalizations.first == "ko" ? "ko" : "en"
}

func localized(_ korean: String, _ english: String) -> String {
    AppLanguage.code == "ko" ? korean : english
}
