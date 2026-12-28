import { Translations } from "./pt";
/**
 * English UI copy.
 *
 * Typed as `Translations` so it must mirror every key and value signature of
 * the Portuguese table.
 */
export const en: Translations = {
  notifications: "Notifications",
  favorites: "Favorites",
  history: "History",
  back: "Back",
  openMenu: "Open menu",
  changeLanguage: "Change language",
  settings: "Settings",
  privacyPolicy: "Privacy",
  randomWord: "Random word",
  meanings: "Meanings",
  searchPlaceholder: "Search the dictionary",
  searchNoResults: "No results found",
  searchNoResultsDesc: "Try searching for a different term",
  tabDefinition: "Definition",
  tabExamples: "Examples",
  tabRelated: "Related",
  synonyms: "Synonyms",
  antonyms: "Antonyms",
  noExamples: "No examples available",
  seeAlso: "See also",
  rhymesWith: (word: string) => `Rhymes with ${word}`,
  meaning: "Meaning",
  sensitiveTitle: "Sensitive Content",
  sensitiveDesc:
    "This word may be sensitive, offensive or pejorative. It may refer to body parts or biological functions. We recommend using it with care and respect, depending on the context and audience.",
  contributor: "Contributor",
  contributors: "Contributors",
  contributorsThanks: "We appreciate the contributions to the Angolan Dictionary",
  noFavorites: "No favorites yet",
  noFavoritesDesc:
    "Add words to your favorites by tapping the heart icon when viewing a word.",
  noHistory: "No history yet",
  noHistoryDesc:
    "When you view words, they will appear here for quick access.",
  loading: "Loading...",
  loadingFavorites: "Loading favorites...",
  favoritesTitle: "Favorites",
  favoritesCount: (n: number) =>
    `${n} favorite word${n !== 1 ? "s" : ""}`,
  historyTitle: "History",
  historyCount: (n: number) =>
    `${n} word${n !== 1 ? "s" : ""} recently accessed`,
  notificationsTitle: "Notifications",
  notificationsInfo: "Choose which notifications you want to receive during the day.",
  notificationTypesTitle: "Notification types",
  notifMorningLabel: "Morning word",
  notifMorningDesc: "A special word every day at 9am",
  notifAfternoonLabel: "Afternoon curiosity",
  notifAfternoonDesc: "A curiosity about Angolan Portuguese at 5pm",
  notifWeekendLabel: "Weekend special",
  notifWeekendDesc: "A special word on Saturdays at 2pm",
  notifStreakLabel: "Learning streak",
  notifStreakDesc: "Track your consecutive days of learning",
  settingsTitle: "Settings",
  menuAbout: "About the Dictionary",
  menuAboutText:
    "The Angolan Dictionary is a project dedicated to the preservation and promotion of Angolan Portuguese. Our goal is to provide a platform for everyone to learn and better understand the words and expressions of our rich linguistic culture.",
  menuWordsCount: (n: number) => `Currently, we have ${n} registered words!`,
  menuHowToSearch: "How to Search",
  menuHowToSearchText1:
    "Prefer to search for terms in the masculine singular or verbs in the infinitive.",
  menuHowToSearchText2:
    "Our algorithm can find words even if typed according to pronunciation (e.g. ",
  menuRateApp: "Rate the App",
  menuWebsite: "Our Website",
  menuPrivacyPolicy: "Privacy Policy",
  menuTerms: "Terms of Use (EULA)",
  updateAvailable: "Update available",
  updateNow: "Update",
  menuVersion: "Version",
  privacySettingsTitle: "Privacy and data",
  privacySettingsIntro:
    "Control what the app may collect. Changes apply immediately.",
  privacyAnalytics: "Usage analytics",
  privacyAnalyticsDesc:
    "Usage events (screens, words and searches) sent to Firebase.",
  privacyAds: "Personalised ads",
  privacyAdsDesc:
    "Uses the advertising identifier to show more relevant ads.",
  privacyRequiresConsent:
    "Ad consent is required. Open the privacy options to give it.",
  privacyReset: "Reset preferences",
  privacyResetDone: "Preferences reset.",
  menuPrivacyOptions: "Privacy options",
  legalTermsTitle: "Terms of Use",
  legalPrivacyTitle: "Privacy Policy",
  legalLastUpdated: (date: string) => `Last updated: ${date}`,
  legalConsentTitle: "Terms and Privacy",
  legalConsentUpdateTitle: "Updated terms",
  legalConsentIntro:
    "Before you continue, read and accept the Terms of Use and the Privacy Policy of the app.",
  legalConsentUpdateIntro:
    "We updated the Terms of Use and/or the Privacy Policy. To keep using the app, read and accept the current version.",
  legalConsentCheckbox:
    "I have read and agree to the Terms of Use and the Privacy Policy.",
  legalConsentAccept: "Accept and continue",
  legalConsentWarning: "Check the box to continue.",
  legalBack: "Back",
  privacyTitle: "Privacy",
  brandSubtitle: "Angolan Portuguese",
  translationLabel: "🌍 Translation (EN):",
  descriptionTitle: "Description",
  partOfSpeechSingular: "Part of Speech",
  partOfSpeechPlural: "Parts of Speech",
  posDescriptions: {
    substantivo: "Word that names beings, objects, places, feelings, etc.",
    adjetivo: "Word that describes or qualifies a noun",
    verbo: "Word that expresses action, state or phenomenon",
    "advérbio": "Word that modifies a verb, adjective or another adverb",
    "preposição": "Word that establishes a relationship between terms",
    "conjunção": "Word that links clauses or terms",
    pronome: "Word that replaces or accompanies a noun",
    numeral: "Word that expresses quantity, order or position",
    artigo: "Word that accompanies a noun, determining it",
    "interjeição": "Word that expresses emotion, feeling or exclamation",
    "expressão idiomática": "Set of words whose meaning cannot be deduced from their literal meaning",
    default: "Grammatical class of the word",
  },
  shareWordMessage: (word: string, means: string, url: string) =>
    `${word} - means [${means}]\n${url}`,
  sensitiveWordAlert: "This word may be sensitive",
  exampleTitle: (count: number) =>
    count > 1 ? "Examples" : "Example",
  searchHeaderWords: "Words",
  searchHeaderSynonyms: "Synonyms",
  searchHeaderMeanings: "Meanings",
  searchHeaderEnglish: "English",
  attPrePromptTitle: "Help keep the dictionary free",
  attPrePromptBody:
    "Dicionário Angolano is 100% free thanks to ads. On the next screen, you can choose whether to allow more relevant ads on your device.",
  attPrePromptNote:
    "Your choice never limits access to any words and can be changed anytime in iOS Settings.",
  attPrePromptContinue: "Continue",
};
