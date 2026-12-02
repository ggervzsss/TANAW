import { ChevronRight } from "lucide-react";
import { useId, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { UserRole } from "@/shared/types/role.types";
import { categoryDescription, type HelpPortalGuide } from "../data/support";
import {
  HELP_QUESTIONS_TOPIC,
  articlesByKind,
  faqsByCategory,
  featuredFaqs,
  helpKindGroupTitle,
  helpTopicSearch,
  startHereArticles,
  type HelpArticle,
  type HelpCategory,
  type HelpFaq,
} from "../model/helpArticles";
import { ArticleRows } from "./ArticleRows";
import { Breadcrumb } from "./Breadcrumb";
import { FaqList } from "./FaqList";
import { PortalGuide } from "./PortalGuide";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many guides the home offers under Start here, and how many questions it opens with. */
const START_HERE_COUNT = 4;
const HOME_FAQ_COUNT = 6;

type HelpLandingProps = {
  role: UserRole;
  categories: HelpCategory[];
  articles: HelpArticle[];
  faqs: HelpFaq[];
  articlePath: (id: string) => string;
};

/**
 * The Help Center home, under the search: a few guides to read first, every topic as one entry
 * (its name, one line on what it covers, how many guides), then the questions asked most. Each
 * thing appears once; a topic's guides and steps are a step further in.
 */
export function HelpLanding({ role, categories, articles, faqs, articlePath }: HelpLandingProps) {
  const startId = useId();
  const browseId = useId();
  const start = startHereArticles(articles, START_HERE_COUNT);
  const questions = featuredFaqs(faqs, HOME_FAQ_COUNT);

  return (
    <div className="help-view">
      {start.length > 0 && (
        <section className="help-section" aria-labelledby={startId}>
          <div className="help-section-header">
            <h2 id={startId} className="help-section-title">
              Start here
            </h2>
          </div>
          <ArticleRows articles={start} articlePath={articlePath} label="Start here" columns compact />
        </section>
      )}

      <section className="help-section" aria-labelledby={browseId}>
        <div className="help-section-header">
          <h2 id={browseId} className="help-section-title">
            Browse by topic
          </h2>
        </div>
        <CategoryIndex role={role} categories={categories} />
      </section>

      <FaqList
        key="home"
        title="Frequently asked questions"
        faqs={questions}
        articles={articles}
        articlePath={articlePath}
        showCount={false}
        footer={
          faqs.length > questions.length ? (
            <Link to={{ search: helpTopicSearch(HELP_QUESTIONS_TOPIC) }} className="help-quiet-button help-more">
              All {faqs.length} questions
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          ) : null
        }
      />
    </div>
  );
}

/** Every topic as one entry: its name, one line on what it covers, and how many guides it holds. */
function CategoryIndex({ role, categories }: { role: UserRole; categories: HelpCategory[] }) {
  return (
    <ul className="help-index" role="list">
      {categories
        .filter((category) => category.articleCount > 0)
        .map((category, index) => (
          <li key={category.name} style={{ "--help-row": index } as CSSProperties}>
            <Link to={{ search: helpTopicSearch(category.name) }} className="help-index-item">
              <span className="help-index-name">
                {category.name}
                <ChevronRight size={16} aria-hidden="true" className="help-row-arrow" />
              </span>
              <span className="help-index-description">{categoryDescription(category.name, role)}</span>
              <span className="help-index-count">
                {plural(category.articleCount, "guide")}
                {category.faqCount > 0 && ` · ${plural(category.faqCount, "question")}`}
              </span>
            </Link>
          </li>
        ))}
    </ul>
  );
}

type TopicViewProps = {
  role: UserRole;
  category: string;
  articles: HelpArticle[];
  faqs: HelpFaq[];
  basePath: string;
  portalName: string;
  guide?: HelpPortalGuide;
  articlePath: (id: string) => string;
};

/** One topic: the way back, its name and line, its guides grouped by kind, then its questions. */
export function TopicView({ role, category, articles, faqs, basePath, portalName, guide, articlePath }: TopicViewProps) {
  const topicArticles = articles.filter((article) => article.category === category);
  const topicFaqs = faqs.filter((faq) => faq.category === category);
  const groups = articlesByKind(topicArticles);

  return (
    <div className="help-view">
      <TopicHeader basePath={basePath} category={category} description={categoryDescription(category, role)} articleCount={topicArticles.length} faqCount={topicFaqs.length} />
      {guide && category === "Getting started" && <PortalGuide portalName={portalName} guide={guide} />}
      {groups.map((group) => (
        <KindGroup key={group.kind} title={helpKindGroupTitle[group.kind]} articles={group.articles} articlePath={articlePath} />
      ))}
      <FaqList key={category} title={`Questions about ${category}`} faqs={topicFaqs} articles={articles} articlePath={articlePath} headingLevel={3} />
    </div>
  );
}

function TopicHeader({ basePath, category, description, articleCount, faqCount }: { basePath: string; category: string; description?: string; articleCount: number; faqCount: number }) {
  return (
    <div className="help-view-header">
      <Breadcrumb basePath={basePath} category={category} />
      <h2 className="help-view-title">{category}</h2>
      {description && <p className="help-view-description">{description}</p>}
      <p className="help-view-count">
        {articleCount > 0 && plural(articleCount, "guide")}
        {articleCount > 0 && faqCount > 0 && " · "}
        {faqCount > 0 && plural(faqCount, "question")}
      </p>
    </div>
  );
}

function KindGroup({ title, articles, articlePath }: { title: string; articles: HelpArticle[]; articlePath: (id: string) => string }) {
  const titleId = useId();
  return (
    <section className="help-section" aria-labelledby={titleId}>
      <div className="help-section-header">
        <div className="help-section-heading">
          <h3 id={titleId} className="help-section-title">
            {title}
          </h3>
          <span className="help-section-count">{plural(articles.length, "guide")}</span>
        </div>
      </div>
      <ArticleRows articles={articles} articlePath={articlePath} compact />
    </section>
  );
}

/** Every question the reader's role has, grouped under its topic. */
export function QuestionsView({ basePath, faqs, articles, articlePath }: { basePath: string; faqs: HelpFaq[]; articles: HelpArticle[]; articlePath: (id: string) => string }) {
  const groups = faqsByCategory(faqs);
  return (
    <div className="help-view">
      <TopicHeader basePath={basePath} category={HELP_QUESTIONS_TOPIC} description="Short answers, by topic. Each links to the guide with the full steps." articleCount={0} faqCount={faqs.length} />
      {groups.map((group) => (
        <FaqList key={group.category} title={group.category} faqs={group.faqs} articles={articles} articlePath={articlePath} headingLevel={3} />
      ))}
    </div>
  );
}
