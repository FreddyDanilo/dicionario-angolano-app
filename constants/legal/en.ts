import { OPERATOR_INFO } from "../company-info";
import type { LegalDocumentContent } from "./types";

/** Official website, repeated in the documents so the module stays self-contained. */
const WEBSITE = "https://dicionarioangolano.com/";
const CONTACT_EMAIL = OPERATOR_INFO.supportEmail;
const ANPC_SAL_URL = OPERATOR_INFO.anpcSalUrl;

/**
 * English version of the Terms of Use.
 *
 * Mirrors the Portuguese document clause by clause; the Portuguese version
 * prevails in case of divergence. Keep both in sync whenever either changes.
 */
export const TERMS_EN: LegalDocumentContent = {
  title: "Terms of Use",
  blocks: [
    {
      type: "paragraph",
      text: "These Terms of Use form the end user licence agreement (\"EULA\") between you and the developer of the \"Dicionário Angolano\" application (the \"App\"). By downloading, installing or using the App you confirm that you have read, understood and accepted these Terms. If you do not agree, you must stop using and uninstall the App.",
    },
    { type: "heading", text: "In short" },
    {
      type: "list",
      items: [
        "The App is an informative dictionary of Angolan Portuguese. Its content is educational and does not replace official or normative sources.",
        "Usage is free. The free version shows ads, which keep the service available.",
        "No account is required. Favourites, history and language stay on your device.",
        "There are no purchases, subscriptions or paid content.",
        "Uninstalling the App removes the data stored locally.",
      ],
    },
    { type: "heading", text: "1. Identification and contact" },
    {
      type: "paragraph",
      text: `The App is developed and operated by the European Union (Romania) registered operator identified at the bottom of this document (the "Developer" or "Operator"). Official support and privacy contact: ${CONTACT_EMAIL}.`,
    },
    { type: "link", text: "Official website", url: WEBSITE },
    { type: "heading", text: "2. Acceptance, scope and capacity" },
    {
      type: "paragraph",
      text: "These Terms apply to the installation and use of the App on iOS and Android, regardless of the store through which it was obtained. You confirm that you have the legal capacity to enter into this contract; if you are a minor, you confirm that you do so with the authorisation and supervision of a legal guardian.",
    },
    { type: "heading", text: "3. Service description" },
    {
      type: "paragraph",
      text: "The App provides a dictionary of Angolan Portuguese terms with meanings, examples, synonyms, antonyms, rhymes and audio pronunciation when available. The service is informative, requires no registration, has no user accounts, does not allow user-submitted content and includes no purchases or subscriptions.",
    },
    { type: "heading", text: "4. Relationship with the stores" },
    {
      type: "paragraph",
      text: "On iOS, you acknowledge that these Terms are concluded only between you and the Developer, and not with Apple. Apple is not responsible for the App or its content, has no obligation to provide maintenance or support and is not a party to any claims relating to the App. The licence is limited to using the App on Apple-branded devices that you own or control, under the App Store Terms of Use.",
    },
    {
      type: "paragraph",
      text: "Apple and its subsidiaries are third-party beneficiaries of these Terms and may enforce them. Apple's Standard End User License Agreement for Applications is deemed incorporated into these Terms; if these Terms conflict with that standard licence regarding your use of the App, these Terms prevail, without prejudice to mandatory provisions of applicable law.",
    },
    {
      type: "paragraph",
      text: "On Google Play, you acknowledge that Google is not a party to these Terms and that obtaining and using the App is also subject to the Google Play Terms of Service. Support, complaints and responsibility for the App rest with the Developer.",
    },
    {
      type: "link",
      text: "Apple standard EULA",
      url: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/",
    },
    {
      type: "link",
      text: "Google Play Terms of Service",
      url: "https://play.google.com/intl/en/about/play-terms/",
    },
    { type: "heading", text: "5. Licence to use" },
    {
      type: "paragraph",
      text: "The Developer grants you a personal, limited, non-exclusive, non-transferable and revocable licence to install and use the App on a device you own or control, for personal and non-commercial use only. The licence terminates automatically if you breach these Terms or uninstall the App.",
    },
    { type: "heading", text: "6. Content and intellectual property" },
    {
      type: "paragraph",
      text: "The text, organisation, graphic elements, audio files, database and code of the App are protected by intellectual property rights held by the Developer or its licensors. You may not copy, extract, redistribute, sell, sublicense or commercially exploit the content, nor create derivative products, without prior written permission.",
    },
    {
      type: "paragraph",
      text: "Third-party trademarks, logos and names belong to their respective owners and are used for identification only. Public sources used to compile the dictionary are credited in the App or on the website where applicable.",
    },
    {
      type: "notice",
      text: "Automated extraction of the dictionary, the audio files or any database from the App is expressly prohibited.",
    },
    { type: "heading", text: "7. Acceptable use" },
    {
      type: "paragraph",
      text: "You agree not to: (a) reverse engineer, decompile or attempt to obtain the source code, except to the extent permitted by law; (b) bypass technical protection measures; (c) interfere with the App or with the third-party services that support it; (d) use the App for unlawful purposes; (e) remove copyright or proprietary notices.",
    },
    { type: "heading", text: "8. Ads and consent" },
    {
      type: "paragraph",
      text: "The App is supported by advertising provided by Google AdMob and its mediation partners (including Meta Audience Network). Ads may be personalised or non-personalised, depending on your choice in the consent screen. You can review or change that choice at any time through \"Privacy and data\" in the App menu.",
    },
    {
      type: "paragraph",
      text: "Declining personalisation does not remove ads: non-personalised ads are shown instead. The Developer does not control the content of the ads shown by the advertising network; interacting with an ad is your responsibility and is governed by that advertiser's terms.",
    },
    { type: "heading", text: "9. Availability and updates" },
    {
      type: "paragraph",
      text: "The App is provided \"as is\". The Developer may change, suspend or discontinue features and may ship updates through the stores or over the air. Some updates may be required to keep using the App and may require a minimum operating system version.",
    },
    { type: "heading", text: "10. Disclaimer of warranties" },
    {
      type: "paragraph",
      text: "To the maximum extent permitted by applicable law, the App is provided without warranties of any kind, express or implied, including accuracy, fitness for a particular purpose or non-infringement. The content may contain errors, omissions, regionalisms or outdated information and does not constitute professional advice.",
    },
    { type: "heading", text: "11. Limitation of liability" },
    {
      type: "paragraph",
      text: "To the maximum extent permitted by applicable law, the Developer is not liable for indirect, incidental, special or consequential damages, or for lost profits, arising from the use of or inability to use the App.",
    },
    {
      type: "paragraph",
      text: "Nothing in these Terms excludes or limits liability for wilful misconduct, gross negligence, death or personal injury, nor any mandatory consumer rights under the law of your country of residence.",
    },
    { type: "heading", text: "12. Indemnity" },
    {
      type: "paragraph",
      text: "You indemnify the Developer for damages arising from your use of the App in breach of these Terms or of third-party rights, to the extent permitted by applicable law.",
    },
    { type: "heading", text: "13. Minors" },
    {
      type: "paragraph",
      text: "The App is not directed at children under 13. If you are a minor, use the App with the supervision of a legal guardian, who is responsible for accepting these Terms.",
    },
    { type: "heading", text: "14. Termination and suspension" },
    {
      type: "paragraph",
      text: "The Developer may suspend or terminate access to the App if you breach these Terms, without prejudice to other remedies. You may stop using the App at any time by uninstalling it. The sections on intellectual property, disclaimers, liability and governing law survive termination.",
    },
    { type: "heading", text: "15. Changes to these Terms" },
    {
      type: "paragraph",
      text: "The Developer may update these Terms. When a change is material, you will be informed in the App and asked to accept the new version on the next launch. The last update date is shown at the top of the document and the current version replaces previous ones.",
    },
    { type: "heading", text: "16. Governing law, jurisdiction and disputes" },
    {
      type: "paragraph",
      text: `These Terms are governed by the laws of Romania (where the Operator is established in the European Union), without prejudice to mandatory consumer protection laws in your country of residence, including Angola and the European Economic Area. Before any court action, please contact the Operator at ${CONTACT_EMAIL} to try to resolve the matter amicably.`,
    },
    {
      type: "paragraph",
      text: "Consumers residing in the European Union may also use the Alternative Dispute Resolution (SAL) procedure of Romania's National Authority for Consumer Protection (ANPC) or the alternative dispute resolution bodies in their country of residence.",
    },
    {
      type: "link",
      text: "ANPC — Alternative Dispute Resolution (SAL)",
      url: ANPC_SAL_URL,
    },
    { type: "heading", text: "17. General provisions" },
    {
      type: "paragraph",
      text: "If any provision is held invalid, the remaining provisions stay in force. These Terms are the entire agreement between the parties regarding the App and replace prior agreements. A failure to enforce a breach is not a waiver. The Developer may assign these Terms; you may not assign your position without consent. Neither party is liable for failures caused by force majeure.",
    },
    { type: "heading", text: "18. Prevailing language" },
    {
      type: "paragraph",
      text: "These Terms are drafted in Portuguese. Translations, including this English version available in the App, are provided for convenience; in case of divergence, the Portuguese version prevails.",
    },
    { type: "heading", text: "19. Contact and support" },
    {
      type: "paragraph",
      text: `Support for the App is provided by the Operator. For questions about these Terms, write to ${CONTACT_EMAIL}.`,
    },
    { type: "heading", text: "20. Version and history" },
    {
      type: "paragraph",
      text: "Current version: 26 December 2026. Previous versions are available on the website or on request, and the change history is kept by the Operator.",
    },
  ],
};

/**
 * English version of the Privacy Policy.
 *
 * Mirrors the Portuguese document clause by clause; the Portuguese version
 * prevails in case of divergence. Must stay aligned with the Google Play Data
 * Safety form and the App Store privacy labels.
 */
export const PRIVACY_EN: LegalDocumentContent = {
  title: "Privacy Policy",
  blocks: [
    {
      type: "paragraph",
      text: "This Privacy Policy explains how the \"Dicionário Angolano\" application processes personal data. By using the App you confirm that you have read this Policy.",
    },
    { type: "heading", text: "1. Data controller and contact" },
    {
      type: "paragraph",
      text: `The data controller is the European Union (Romania) registered operator identified at the bottom of this Policy. Official privacy contact and rights requests: ${CONTACT_EMAIL}.`,
    },
    { type: "heading", text: "2. Scope and definitions" },
    {
      type: "paragraph",
      text: "This Policy applies to processing carried out through the App on iOS and Android. \"Personal data\" means information relating to an identified or identifiable natural person. \"Processing\" means any operation performed on personal data. The Policy is drafted in Portuguese; translations are for convenience and the Portuguese version prevails in case of divergence.",
    },
    { type: "heading", text: "3. Data processed, purposes and legal bases" },
    {
      type: "list",
      items: [
        "Favourites, word history and language - purpose: running the App; legal basis: performance of the service; stored only on the device.",
        "Legal acceptance record (document dates, app version and time) - purpose: legal compliance and proof of consent; legal basis: legal obligation and legitimate interest; stored only on the device.",
        "Usage events (app open, screens, words viewed, search terms, favourites, shares, language) - purpose: usage analysis and content improvement; legal basis: consent; recipient: Google Firebase Analytics.",
        "Identifiers (advertising ID/IDFA, installation ID) and technical data (model, OS, language) - purpose: advertising and analytics; legal basis: consent; recipients: Google AdMob, Meta Audience Network and Firebase.",
        "Ad data (impressions, clicks, revenue) - purpose: ad delivery and measurement; legal basis: consent; recipient: Google and mediation partners (including Meta Audience Network).",
        "Update technical data (version, platform, IP, installation ID) - purpose: over-the-air updates; legal basis: performance of the service; recipient: Expo (EAS).",
        "Errors captured by the App (message and context) - purpose: stability and defect fixing; legal basis: legitimate interest; recipient: Firebase Analytics.",
      ],
    },
    {
      type: "paragraph",
      text: "We do not process precise location, contacts, photos, microphone, camera, health or financial data, nor user-submitted content, and there are no accounts or authentication.",
    },
    { type: "heading", text: "4. Data stored only on the device" },
    {
      type: "paragraph",
      text: "Favourites, history, language and your acceptance of these documents are stored locally in app storage (MMKV/AsyncStorage). This data is not sent to the Developer's servers, is not encrypted by the storage layer and is deleted when the App is uninstalled.",
    },
    { type: "heading", text: "5. Analytics" },
    {
      type: "paragraph",
      text: "We use Firebase Analytics (Google) to understand how the App is used and to improve the content. Collection is disabled by default and is only enabled after you consent; you can turn it off at any time in \"Privacy and data\". Declining keeps collection off.",
    },
    {
      type: "paragraph",
      text: "Events include app open, screens visited, words opened, search terms, favourites, shares, audio playback, notification opens, errors and ad interactions. Google retains event data for a default period of 14 months, configured in the Developer's Firebase account.",
    },
    { type: "heading", text: "6. Ads and personalisation" },
    {
      type: "paragraph",
      text: "The App shows ads via Google AdMob and its mediation partners, including Meta Audience Network (Meta Platforms, Inc. / Meta Platforms Ireland Limited). Before any ad request, Google's consent form (UMP) is presented. On iOS, you may also be asked for tracking permission (App Tracking Transparency — ATT), whose status is passed to Meta Audience Network so ads are personalised only when authorised.",
    },
    {
      type: "list",
      items: [
        "With consent: ads may be personalised using the advertising identifier.",
        "Without consent: non-personalised ads are requested and the identifier is not used for personalisation.",
        "You can review or withdraw consent in \"Privacy and data\" in the App menu.",
        "Google's advertising partners may receive technical data and identifiers for ad delivery and measurement.",
      ],
    },
    {
      type: "link",
      text: "How Google uses data in advertising",
      url: "https://policies.google.com/technologies/ads",
    },
    { type: "heading", text: "7. Notifications" },
    {
      type: "paragraph",
      text: "The App may schedule local notifications with dictionary words. Notifications are generated on the device, do not pass through the Developer's servers and can be disabled in the system settings or in the App's notifications screen.",
    },
    { type: "heading", text: "8. Updates and technical checks" },
    {
      type: "paragraph",
      text: "The App uses Expo Updates to receive over-the-air updates, sending technical data such as app version, platform, installation identifier and IP address to Expo (EAS) servers. To verify real internet connectivity before requesting ads, the App may also perform technical HTTP HEAD probes against diagnostic endpoints operated by Google, Cloudflare and Apple, exposing your IP address to those providers. Obtaining and updating the App through the stores is also subject to Apple's and Google's policies.",
    },
    { type: "heading", text: "9. Sharing and subprocessors" },
    {
      type: "paragraph",
      text: "We do not sell personal data. We share data only with the providers needed to run the App, acting as subprocessors or independent controllers under their own policies:",
    },
    {
      type: "list",
      items: [
        "Google (AdMob, Firebase Analytics), for advertising, connectivity checks and usage statistics.",
        "Meta Platforms (Meta Audience Network), as an advertising mediation partner via Google AdMob.",
        "Cloudflare, for technical connectivity check probes (IP address only).",
        "Expo (EAS Update), for over-the-air update delivery.",
        "Apple and Google, as app stores, connectivity checks, distribution, updates and aggregated reports.",
      ],
    },
    {
      type: "link",
      text: "Google Privacy Policy",
      url: "https://policies.google.com/privacy",
    },
    {
      type: "link",
      text: "Meta Privacy Policy (Audience Network)",
      url: "https://www.facebook.com/privacy/policy/",
    },
    {
      type: "link",
      text: "Cloudflare Privacy Policy",
      url: "https://www.cloudflare.com/privacypolicy/",
    },
    {
      type: "link",
      text: "Apple Privacy",
      url: "https://www.apple.com/legal/privacy/",
    },
    { type: "heading", text: "10. International transfers" },
    {
      type: "paragraph",
      text: "The providers listed above may process data outside Angola, including in the United States and the European Union. Those transfers rely on adequate contractual safeguards, such as the European Commission's Standard Contractual Clauses and, where applicable, the EU-U.S. Data Privacy Framework.",
    },
    { type: "heading", text: "11. Retention" },
    {
      type: "list",
      items: [
        "Favourites, history, language and legal acceptance: until you delete them or uninstall the App.",
        "Analytics events: 14 months (retention configured in Firebase).",
        "Advertising data: according to Google's retention policies.",
        "Update technical data: for as long as needed to deliver the update, according to Expo.",
      ],
    },
    { type: "heading", text: "12. Security" },
    {
      type: "paragraph",
      text: "We apply appropriate technical and organisational measures to protect data. Data stored locally is not encrypted by the app storage layer, so protecting the device with a passcode is recommended. No internet transmission is completely secure, so absolute security cannot be guaranteed.",
    },
    { type: "heading", text: "13. Your rights" },
    {
      type: "paragraph",
      text: "Under the GDPR, the UK GDPR, Angola's Law 22/11 and, where applicable, the LGPD and US state laws, you may request access, rectification, erasure, restriction, portability or objection to processing, and withdraw consent at any time, without affecting the lawfulness of processing already carried out.",
    },
    {
      type: "list",
      items: [
        `To exercise your rights, write to ${CONTACT_EMAIL}; we reply within 30 days.`,
        "To withdraw ad consent, use \"Privacy and data\" in the App.",
        "To delete local data, remove items from history/favourites or uninstall the App.",
        "You may lodge a complaint with Romania's National Supervisory Authority for Personal Data Processing (ANSPDCP — dataprotection.ro), Angola's Data Protection Agency (APD — apd.ao), or your local supervisory authority.",
      ],
    },
    {
      type: "link",
      text: "ANSPDCP — Romanian Data Protection Authority",
      url: "https://www.dataprotection.ro/",
    },
    {
      type: "link",
      text: "Angola Data Protection Agency",
      url: "https://www.apd.ao/",
    },
    { type: "heading", text: "14. Minors" },
    {
      type: "paragraph",
      text: "The App is not directed at children under 13 and does not intentionally collect data from minors. No processing is requested for advertising directed at children. If a legal guardian believes a minor provided data, they may contact us for erasure.",
    },
    { type: "heading", text: "15. No sale and no sharing" },
    {
      type: "paragraph",
      text: "We do not sell personal data. Personalised advertising may be considered \"sharing\" under some US state laws; you can opt for non-personalised ads in \"Privacy and data\", which prevents that sharing for personalisation.",
    },
    { type: "heading", text: "16. Automated decisions" },
    {
      type: "paragraph",
      text: "No decisions with legal or similarly significant effects are made solely on the basis of automated processing, including profiling.",
    },
    { type: "heading", text: "17. Changes, version and contact" },
    {
      type: "paragraph",
      text: "This Policy may be updated to reflect changes in the App, our service providers or applicable law. Material changes will be communicated in the App and, whenever required by law, we will ask for your consent again. The last update date is shown at the top of the document.",
    },
    {
      type: "paragraph",
      text: `Current version: 26 December 2026. For questions about this Policy, write to ${CONTACT_EMAIL}.`,
    },
  ],
};
