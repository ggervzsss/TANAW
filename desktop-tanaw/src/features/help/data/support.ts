/** "Still stuck?" on the Help Center home, and "Still need help?" at the end of an article. */
export const helpSupport = {
  home: {
    title: "Still stuck?",
    paragraphs: [
      "Send IT a request from Requests in General Settings. Say what happened in your own words, and attach photos if they help. IT replies in the request, and a notification tells you when they do.",
      "If you cannot sign in, select Contact support on the sign-in screen. IT replies to the email you give.",
    ],
  },
  article: {
    title: "Still need help?",
    paragraphs: ["Send IT a request, or continue one you already sent."],
  },
} as const;

export type HelpSupportVariant = keyof typeof helpSupport;
