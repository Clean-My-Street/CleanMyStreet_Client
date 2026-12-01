// The privacy policy and terms of service shown in the app.
//
// BEFORE RELEASE: fill in LEGAL_OPERATOR_NAME and LEGAL_CONTACT_EMAIL, have the
// text reviewed by someone qualified in South African law (POPIA, the Consumer
// Protection Act and the ECT Act), and publish the same text at a public URL for
// the App Store and Google Play listings.
//
// When either document changes materially, update LEGAL_VERSION and
// LEGAL_EFFECTIVE_DATE. New sign-ups record the version they agreed to.

export const LEGAL_VERSION = "2026-12-01";
export const LEGAL_EFFECTIVE_DATE = "1 December 2026";

// The person or organisation responsible for CleanMyStreet (the "responsible
// party" under POPIA) and where people can reach them about privacy, content
// and payments.
export const LEGAL_OPERATOR_NAME = "[Operator name — fill in before release]";
export const LEGAL_CONTACT_EMAIL = "[contact email — fill in before release]";

export type LegalDocumentId = "privacy" | "terms";

export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

export type LegalDocument = {
  title: string;
  summary: string;
  sections: LegalSection[];
};

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  privacy: {
    title: "Privacy Policy",
    summary:
      "What CleanMyStreet collects, why, who it is shared with, and the choices you have. Written with South Africa's Protection of Personal Information Act (POPIA) in mind.",
    sections: [
      {
        heading: "Who we are",
        paragraphs: [
          `CleanMyStreet is run by ${LEGAL_OPERATOR_NAME}, the responsible party for your personal information. Contact us at ${LEGAL_CONTACT_EMAIL} with any privacy question or request.`,
        ],
      },
      {
        heading: "What we collect",
        paragraphs: [
          "Account details: your full name, email address and home address, and, if you add them, your phone number, a short bio and a profile picture. Your password is handled by our sign-in provider and we never see it.",
          "Dumping reports: the photo you take, its GPS location, the waste type, your description and an optional site name.",
          "Community activity: your posts, comments and likes, people you block, and any content you report to us.",
          "Campaigns and payments: your pledges, and for payments the amount, the campaign, the payment status and Ozow's transaction reference. You pay inside Ozow's own pages; we never receive your bank login details or account numbers.",
          "Your settings and saved items: notification and privacy preferences, and the sites and campaigns you save.",
          "Your device location: used while you use the app to show nearby sites and waste facilities, unless you turn off Location services in Settings. It is not stored on your profile.",
          "Device and diagnostics: if you turn on report and campaign alerts, a push notification token for your device so we can send them. If the app crashes, a crash report with the error, your device model and operating system, and your anonymous user ID (not your name or email).",
        ],
      },
      {
        heading: "How we use it",
        paragraphs: [
          "To run your account, publish and verify dumping reports, run cleanup campaigns, process payments, show community content, send you the notifications you have turned on, keep the community safe, and stop abuse and fraud.",
          "We do not sell your personal information, and we do not use it for advertising.",
        ],
      },
      {
        heading: "What other people can see",
        paragraphs: [
          "Published dumping reports show the photo, location, waste type and description, but not who made them.",
          "Community posts and comments show your name to other signed-in users, unless you turn off \"Show my name in Community\" in Privacy & Security, in which case they show \"Community member\".",
          "Our moderators can see dumping reports before they are published, content that has been reported, and payment records needed to issue refunds.",
          "Your home address, email, phone number, pledges and payments are never shown to other users.",
        ],
      },
      {
        heading: "Who we share it with",
        paragraphs: [
          "Google Firebase stores our data and runs our servers and sign-in. Its servers may be outside South Africa, including in the United States; Google protects the data under its own data-processing terms.",
          "Ozow processes payments you choose to make.",
          "Expo (650 Industries) delivers push notifications to your device. Sentry receives crash reports. Both may process data outside South Africa.",
          "When you search for nearby waste facilities, your approximate location is sent to the OpenStreetMap Overpass service and, if enabled, Google Places, to find results near you.",
          "We may also share information when the law requires it, or to protect people's safety.",
        ],
      },
      {
        heading: "How long we keep it",
        paragraphs: [
          "We keep your account information until you delete your account. Published dumping reports stay up after that, without any link to you, because they are part of the public record of the site.",
          "Payment records are kept for as long as tax and accounting law requires, linked only to an anonymous ID once your account is deleted.",
        ],
      },
      {
        heading: "Deleting your account",
        paragraphs: [
          "You can delete your account at any time in Profile › Privacy & Security › Delete account. This permanently removes your profile, profile picture, posts, comments, likes, saved items, notifications, block list and the link between you and your reports. It cannot be undone.",
          `If you cannot get into the app, email ${LEGAL_CONTACT_EMAIL} from the address on your account and we will delete it for you.`,
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "You can ask to see the personal information we hold about you, have it corrected, or object to how it is used. You can correct most details yourself in Edit Profile.",
          "If you are unhappy with how we handle your information, you can complain to South Africa's Information Regulator (inforegulator.org.za).",
        ],
      },
      {
        heading: "Security",
        paragraphs: [
          "Data is sent over encrypted connections, and access rules limit each user to their own private information. No system is perfectly secure, so use a strong password you don't use anywhere else.",
        ],
      },
      {
        heading: "Children",
        paragraphs: [
          "CleanMyStreet is not intended for children under 13. If you are under 18, you need a parent or guardian's permission to use it.",
        ],
      },
      {
        heading: "Changes to this policy",
        paragraphs: [
          "If we change this policy in a way that matters, we will tell you in the app before the change applies.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    summary:
      "The rules for using CleanMyStreet. By creating an account you agree to them.",
    sections: [
      {
        heading: "About these terms",
        paragraphs: [
          `These terms are an agreement between you and ${LEGAL_OPERATOR_NAME}, which runs CleanMyStreet. If you don't agree with them, please don't use the app.`,
        ],
      },
      {
        heading: "Your account",
        paragraphs: [
          "Give accurate details when you sign up and keep your password private. You are responsible for what happens on your account.",
          "You must be at least 13, and if you are under 18 you need a parent or guardian's permission.",
        ],
      },
      {
        heading: "No tolerance for abusive content",
        paragraphs: [
          "There is no tolerance for objectionable content or abusive users. Do not post anything that is hateful, harassing, threatening, sexual, violent, illegal, misleading or spam, or that shares someone else's personal information.",
          "You can report any post or comment, and block any user, from the ⋯ menu next to it. We review reports within 24 hours, remove content that breaks these rules, and suspend or remove the accounts responsible.",
        ],
      },
      {
        heading: "Dumping reports",
        paragraphs: [
          "Only report real dumping sites, with your own photos. Don't make false reports.",
          "Stay safe: don't go onto private property, approach hazardous waste, or confront anyone while reporting. In an emergency, contact the authorities.",
          "Reports are published for the community and may be shared with municipalities and cleanup partners.",
        ],
      },
      {
        heading: "Content you post",
        paragraphs: [
          "You keep ownership of what you post. You give us permission to display, store and share it within CleanMyStreet and with cleanup partners so the service can work.",
          "We may remove any content, or limit any account, that we believe breaks these terms.",
        ],
      },
      {
        heading: "Pledges and payments",
        paragraphs: [
          "A pledge is a statement of support. It is not a payment and does not take money from you.",
          "A campaign opens for pledges and payments only after a moderator has verified the reported site.",
          "Payments are made through Ozow and go towards the campaign you choose. Funding goals and cleanup timelines are estimates, and we cannot guarantee that a cleanup will happen by a particular date.",
          "If a campaign is cancelled, we refund payments made to it to the account you paid from, and tell you in the app when the refund has been made.",
          `If you think a payment went wrong, contact us at ${LEGAL_CONTACT_EMAIL}.`,
        ],
      },
      {
        heading: "Using the service fairly",
        paragraphs: [
          "Don't misuse the app: no attempts to break its security, overload it, collect other users' information, or use it for anything unlawful.",
        ],
      },
      {
        heading: "Information in the app",
        paragraphs: [
          "Site locations, news and nearby facility listings come from users and third parties, including OpenStreetMap and Google. We do our best, but we can't promise they are always accurate or up to date.",
        ],
      },
      {
        heading: "Liability",
        paragraphs: [
          "CleanMyStreet is provided as it is. As far as the law allows, we are not liable for indirect losses or for losses caused by other users or third-party services. Nothing in these terms limits rights you have under the Consumer Protection Act or other South African law.",
        ],
      },
      {
        heading: "Ending your use",
        paragraphs: [
          "You can stop using CleanMyStreet and delete your account at any time. We may suspend or close accounts that break these terms.",
        ],
      },
      {
        heading: "Changes and governing law",
        paragraphs: [
          "We may update these terms and will tell you in the app before important changes apply. These terms are governed by the laws of the Republic of South Africa.",
          `Questions? Contact ${LEGAL_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
};
