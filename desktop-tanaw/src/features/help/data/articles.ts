import type { HelpArticle } from "../model/help-articles";
import { cameraArticles } from "./articles-cameras";
import { dashboardArticles, notificationArticles } from "./articles-dashboard";
import { reportArticles } from "./articles-reports";
import { accountArticles, gettingStartedArticles } from "./articles-start";
import { requestArticles, settingsArticles } from "./articles-support";
import { troubleshootingArticles } from "./articles-troubleshooting";

/**
 * Every Enterprise Portal help article, topic by topic in the Help Center order. Each one is
 * written from the screens as they are: its labels, messages and steps match the app.
 */
export const helpArticles: HelpArticle[] = [
  ...gettingStartedArticles,
  ...accountArticles,
  ...dashboardArticles,
  ...cameraArticles,
  ...reportArticles,
  ...requestArticles,
  ...notificationArticles,
  ...settingsArticles,
  ...troubleshootingArticles,
];

/** Articles that were renamed, so an older link still opens the guide that replaced it. */
export const helpArticleAliases: Record<string, string> = {
  "camera-connection": "add-camera",
  "camera-troubleshooting": "camera-not-connecting",
  "visitor-metrics": "dashboard-overview",
  "reports-and-sync": "monthly-report-overview",
  "support-tickets": "send-request",
  "account-session": "cant-sign-in",
  "display-preferences": "appearance",
};

/** The article an id names, following a renamed article to the one that replaced it. */
export function findHelpArticle(id: string | null | undefined): HelpArticle | undefined {
  if (!id) return undefined;
  const target = helpArticleAliases[id] ?? id;
  return helpArticles.find((article) => article.id === target);
}
