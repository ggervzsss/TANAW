import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { routePaths } from "../../../app/router/routePaths";
import { findHelpArticle } from "../data/articles";
import type { HelpDestination } from "../model/help-articles";
import { HELP_PARAMS, helpArticleSearch, helpDestinationLocation, helpReturnState, helpScrollState, helpTopicSearch, readHelpReturn, readHelpScroll } from "../model/help-navigation";
import { HelpArticleView } from "./HelpArticleView";
import { HelpHome } from "./HelpHome";
import "../help-center.css";

/**
 * The Enterprise Help Center: the home with its search, a topic (?topic=) or the search results
 * (?q=), or one article (?article=).
 * An article opens at its top; Back to Help Center returns to the search, topic and place it
 * was opened from.
 */
export function HelpCenterView() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const settled = useRef(false);
  const articleId = params.get(HELP_PARAMS.article);
  const article = findHelpArticle(articleId);
  const helpReturn = readHelpReturn(location.state);
  const here = location.pathname + location.search + location.hash;

  const scroller = () => {
    scrollerRef.current ??= rootRef.current?.closest<HTMLElement>(".enterprise-page-scroller") ?? null;
    return scrollerRef.current;
  };

  // The shell restores where this page was scrolled when it opens; after that, each article
  // starts at its top and the home comes back where it was left.
  useLayoutEffect(() => {
    if (!settled.current) {
      settled.current = true;
      scroller();
      return;
    }
    const top = articleId ? 0 : (readHelpScroll(location.state) ?? 0);
    scroller()?.scrollTo({ top, left: 0 });
    // Only a change of article moves the page; the search and topic keep their place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId]);

  const openArticle = (id: string) => {
    const back = articleId ? helpReturn : { search: location.search, scrollTop: scroller()?.scrollTop ?? 0 };
    navigate({ search: helpArticleSearch(id) }, { state: helpReturnState(back) });
  };

  const backToHome = () => {
    navigate({ search: helpReturn?.search ?? "" }, { state: helpScrollState(helpReturn?.scrollTop) });
  };

  const openTopic = (category: string) => {
    navigate({ search: helpTopicSearch(category) });
  };

  const openHome = () => {
    navigate({ search: "" });
  };

  const openPage = (destination: HelpDestination) => {
    const { path, state } = helpDestinationLocation(destination, here);
    navigate(path, state ? { state } : undefined);
  };

  const openRequests = () => navigate(routePaths.enterpriseTickets, { state: { returnTo: here } });

  return (
    <div ref={rootRef} className="help-center">
      {articleId ? (
        <HelpArticleView article={article} scrollerRef={scrollerRef} onBack={backToHome} onOpenTopic={openTopic} onOpenArticle={openArticle} onOpenPage={openPage} onOpenRequests={openRequests} />
      ) : (
        <HelpHome onOpenArticle={openArticle} onOpenTopic={openTopic} onOpenHome={openHome} onOpenRequests={openRequests} />
      )}
    </div>
  );
}
