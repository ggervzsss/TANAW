import type { HelpArticle } from "../model/helpArticles";

/* Staff portal articles: reviewing enterprise reports and making the DOT consolidated reports. */

export const staffArticles: HelpArticle[] = [
  {
    id: "staff-submit-reports",
    title: "Review submissions for a reporting period",
    summary: "Review establishment submissions and mark reports ready for consolidation.",
    roles: ["staff"],
    category: "Reports",
    kind: "guide",
    keywords: ["reports", "reporting month", "review", "accept", "intake"],
    recommended: true,
    sections: [
      {
        heading: "Review submissions",
        steps: ["Open Reports and choose the reporting month.", "Select Review next to a report that is Reviewing.", "Check the VAR 2M form and the submission notes."],
      },
      { heading: "Record your decision", steps: ["Select Accept report to mark it Consolidated."] },
    ],
    relatedArticleIds: ["staff-final-reports"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-final-reports",
    title: "Generate and download DOT reports",
    summary: "Generate the monthly VAR 2M in Reports and find monthly and annual forms in Consolidated Reports.",
    roles: ["staff"],
    category: "Reports",
    kind: "guide",
    keywords: ["monthly report", "annual report", "consolidation", "VAR 2M", "VAR 3M"],
    recommended: true,
    sections: [
      {
        heading: "Generate a monthly report",
        steps: [
          "In Reports, choose the reporting month.",
          "Once every received report is consolidated, select Generate consolidated report. Enterprises that have not sent a report are left out.",
          "Review the VAR 2M, finalize it for the annual report, then select Download PDF or Print.",
        ],
      },
      { heading: "Find a monthly report", steps: ["Open Consolidated Reports and choose the year.", "Select View to open a month's VAR 2M, then Download PDF or Print."] },
      { heading: "Download the annual report", steps: ["In Consolidated Reports, open Annual (VAR 3M).", "Select View for the year you need, then Download PDF or Print."] },
    ],
    relatedArticleIds: ["staff-submit-reports"],
    page: { label: "Open Consolidated Reports", path: "consolidated-reports" },
  },
];
