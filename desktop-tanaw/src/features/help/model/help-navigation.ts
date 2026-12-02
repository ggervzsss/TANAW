import { routePaths } from "../../../app/router/routePaths";
import { notificationFocusState } from "../../notifications/model/notification-target";
import { HELP_QUESTIONS_ANCHOR, HELP_QUESTIONS_TOPIC, sectionAnchor, type HelpDestination } from "./help-articles";

/*
 * Where the Help Center keeps its place. The home keeps the search and the topic in the address
 * (?q= and ?topic=), so they survive opening an article; an article is ?article=<id>, and carries
 * the home it was opened from in its navigation state, so Back to Help Center returns there.
 */

export const HELP_PARAMS = { query: "q", topic: "topic", article: "article" } as const;

const RETURN_KEY = "helpReturn";
const SCROLL_KEY = "helpScroll";

/** The home an article was opened from: its search and topic, and how far down it was scrolled. */
export type HelpReturn = { search: string; scrollTop: number };

export function helpReturnState(back: HelpReturn | null) {
  return back ? { [RETURN_KEY]: back } : null;
}

export function readHelpReturn(state: unknown): HelpReturn | null {
  if (!isRecord(state)) return null;
  const back = state[RETURN_KEY];
  if (!isRecord(back) || typeof back.search !== "string" || typeof back.scrollTop !== "number" || !Number.isFinite(back.scrollTop)) return null;
  // Only the home's own search goes back into the address.
  const search = back.search.startsWith("?") || back.search === "" ? back.search : "";
  return { search, scrollTop: Math.max(0, back.scrollTop) };
}

export function helpScrollState(scrollTop: number | undefined) {
  return scrollTop === undefined ? null : { [SCROLL_KEY]: scrollTop };
}

export function readHelpScroll(state: unknown): number | null {
  if (!isRecord(state)) return null;
  const top = state[SCROLL_KEY];
  return typeof top === "number" && Number.isFinite(top) ? Math.max(0, top) : null;
}

/** The address of an article. */
export function helpArticleSearch(articleId: string) {
  return `?${HELP_PARAMS.article}=${encodeURIComponent(articleId)}`;
}

/** The address of a topic, such as ?topic=camera-setup, or ?topic=questions for every question. */
export function helpTopicSearch(category: string) {
  return `?${HELP_PARAMS.topic}=${category === HELP_QUESTIONS_TOPIC ? HELP_QUESTIONS_ANCHOR : sectionAnchor(category)}`;
}

/** The topic a ?topic= value names, or null for the home. */
export function topicFromParam(param: string | null, categories: readonly { name: string }[]) {
  if (!param) return null;
  if (param === HELP_QUESTIONS_ANCHOR) return HELP_QUESTIONS_TOPIC;
  return categories.find((candidate) => sectionAnchor(candidate.name) === param)?.name ?? null;
}

export type HelpLocation = { path: string; state: Record<string, unknown> | null };

/**
 * Where an article's page button goes. Settings pages get `returnTo`, so their Back button
 * returns to the article; Reports History opens on its own tab.
 */
export function helpDestinationLocation(destination: HelpDestination, returnTo: string): HelpLocation {
  const settings = (path: string): HelpLocation => ({ path, state: { returnTo } });
  switch (destination) {
    case "dashboard":
      return { path: routePaths.enterpriseDashboard, state: null };
    case "cameras":
      return { path: routePaths.enterpriseCameras, state: null };
    case "reports":
      return { path: routePaths.enterpriseReports, state: null };
    case "reports-history":
      return { path: routePaths.enterpriseReports, state: notificationFocusState({ view: "reports", params: { tab: "history" } }) };
    case "notifications":
      return { path: routePaths.enterpriseNotifications, state: null };
    case "profile":
      return settings(routePaths.enterpriseProfile);
    case "security":
      return settings(routePaths.enterpriseSecurity);
    case "appearance":
      return settings(`${routePaths.enterpriseSettings}/appearance`);
    case "requests":
      return settings(routePaths.enterpriseTickets);
    case "developer":
      return settings(routePaths.enterpriseDeveloperSettings);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
