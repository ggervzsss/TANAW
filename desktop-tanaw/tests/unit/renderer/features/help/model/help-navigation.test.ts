import { describe, expect, it } from "vitest";
import { routePaths } from "../../../../../../src/app/router/routePaths";
import { readNotificationFocus } from "../../../../../../src/features/notifications/model/notification-target";
import { helpArticles } from "../../../../../../src/features/help/data/articles";
import { helpFaqs } from "../../../../../../src/features/help/data/faqs";
import { HELP_QUESTIONS_TOPIC, helpCategories } from "../../../../../../src/features/help/model/help-articles";
import {
  helpArticleSearch,
  helpDestinationLocation,
  helpReturnState,
  helpScrollState,
  helpTopicSearch,
  readHelpReturn,
  readHelpScroll,
  topicFromParam,
} from "../../../../../../src/features/help/model/help-navigation";

describe("Help Center navigation", () => {
  it("carries the home an article was opened from, and reads back only a valid one", () => {
    expect(readHelpReturn(helpReturnState({ search: "?q=camera", scrollTop: 420 }))).toEqual({ search: "?q=camera", scrollTop: 420 });
    expect(readHelpReturn(helpReturnState({ search: "https://example.test", scrollTop: -5 }))).toEqual({ search: "", scrollTop: 0 });
    expect(readHelpReturn({ helpReturn: { search: "?q=x", scrollTop: Number.NaN } })).toBeNull();
    expect(readHelpReturn(null)).toBeNull();
    expect(helpReturnState(null)).toBeNull();
  });

  it("returns to the place on the home it was left at", () => {
    expect(readHelpScroll(helpScrollState(300))).toBe(300);
    expect(helpScrollState(undefined)).toBeNull();
    expect(readHelpScroll({ helpScroll: "300" })).toBeNull();
  });

  it("addresses an article by its id", () => {
    expect(helpArticleSearch("add-camera")).toBe("?article=add-camera");
    expect(helpArticleSearch("a b")).toBe("?article=a%20b");
  });

  it("addresses each topic, and every question, and reads the address back", () => {
    const categories = helpCategories(helpArticles, helpFaqs);
    expect(helpTopicSearch("Camera Setup")).toBe("?topic=camera-setup");
    expect(helpTopicSearch("Requests & IT Support")).toBe("?topic=requests-it-support");
    expect(helpTopicSearch(HELP_QUESTIONS_TOPIC)).toBe("?topic=questions");
    for (const category of categories) expect(topicFromParam(new URLSearchParams(helpTopicSearch(category.name)).get("topic"), categories)).toBe(category.name);
    expect(topicFromParam("questions", categories)).toBe(HELP_QUESTIONS_TOPIC);
    expect(topicFromParam("no-such-topic", categories)).toBeNull();
    expect(topicFromParam(null, categories)).toBeNull();
  });

  it("opens settings pages with a way back to the article", () => {
    const back = "/enterprise/help?article=change-password";
    expect(helpDestinationLocation("security", back)).toEqual({ path: routePaths.enterpriseSecurity, state: { returnTo: back } });
    expect(helpDestinationLocation("requests", back)).toEqual({ path: routePaths.enterpriseTickets, state: { returnTo: back } });
    expect(helpDestinationLocation("appearance", back).path).toBe("/enterprise/settings/appearance");
    expect(helpDestinationLocation("cameras", back)).toEqual({ path: routePaths.enterpriseCameras, state: null });
  });

  it("opens Reports History on its own tab", () => {
    const { path, state } = helpDestinationLocation("reports-history", "/enterprise/help");
    expect(path).toBe(routePaths.enterpriseReports);
    expect(readNotificationFocus(state, "reports")).toEqual({ tab: "history" });
  });
});
