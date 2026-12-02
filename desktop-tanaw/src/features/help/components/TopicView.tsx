import { ChevronRight } from "lucide-react";
import { useId, type CSSProperties } from "react";
import { helpArticles } from "../data/articles";
import { helpCategoryDescriptions } from "../data/categories";
import { helpFaqs } from "../data/faqs";
import { HELP_QUESTIONS_TOPIC, articlesByKind, faqsByCategory, featuredFaqs, helpKindGroupTitle, startHereArticles, type HelpArticle, type HelpCategory } from "../model/help-articles";
import { ArticleRows } from "./ArticleRows";
import { Breadcrumb } from "./Breadcrumb";
import { FaqList } from "./FaqList";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many guides the home offers under Start here, and how many questions it opens with. */
const START_HERE_COUNT = 4;
const HOME_FAQ_COUNT = 6;

type LandingProps = {
  categories: HelpCategory[];
  onOpenArticle: (id: string) => void;
  onOpenTopic: (category: string) => void;
};

/**
 * The Help Center home, under the search: a few guides to read first, every topic as one entry
 * (its name, one line on what it covers, how many guides), then the questions asked most. Each
 * thing appears once; a topic's guides and steps are a step further in.
 */
export function HelpLanding({ categories, onOpenArticle, onOpenTopic }: LandingProps) {
  const startId = useId();
  const browseId = useId();
  const start = startHereArticles(helpArticles, START_HERE_COUNT);
  const questions = featuredFaqs(helpFaqs, HOME_FAQ_COUNT);

  return (
    <div className="help-view">
      <section className="help-section" aria-labelledby={startId}>
        <div className="help-section-header">
          <h2 id={startId} className="help-section-title">
            Start here
          </h2>
        </div>
        <ArticleRows articles={start} onOpen={onOpenArticle} label="Start here" columns brief />
      </section>

      <section className="help-section" aria-labelledby={browseId}>
        <div className="help-section-header">
          <h2 id={browseId} className="help-section-title">
            Browse by topic
          </h2>
        </div>
        <ul className="help-index" role="list">
          {categories
            .filter((category) => category.articleCount > 0)
            .map((category, index) => (
              <li key={category.name} style={{ "--help-row": index } as CSSProperties}>
                <button type="button" className="help-index-item" onClick={() => onOpenTopic(category.name)}>
                  <span className="help-index-name">
                    {category.name}
                    <ChevronRight size={16} aria-hidden="true" className="help-row-arrow" />
                  </span>
                  <span className="help-index-description">{helpCategoryDescriptions[category.name]}</span>
                  <span className="help-index-count">
                    {plural(category.articleCount, "guide")}
                    {category.faqCount > 0 && ` · ${plural(category.faqCount, "question")}`}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      </section>

      <FaqList
        key="home"
        title="Frequently asked questions"
        faqs={questions}
        articles={helpArticles}
        onOpenArticle={onOpenArticle}
        showCount={false}
        footer={
          helpFaqs.length > questions.length ? (
            <button type="button" className="help-quiet-button help-more" onClick={() => onOpenTopic(HELP_QUESTIONS_TOPIC)}>
              All {helpFaqs.length} questions
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ) : null
        }
      />
    </div>
  );
}

type TopicViewProps = {
  category: string;
  onHome: () => void;
  onOpenArticle: (id: string) => void;
};

/** One topic: the way back, its name and line, its guides grouped by kind, then its questions. */
export function TopicView({ category, onHome, onOpenArticle }: TopicViewProps) {
  const topicArticles = helpArticles.filter((article) => article.category === category);
  const topicFaqs = helpFaqs.filter((faq) => faq.category === category);
  const groups = articlesByKind(topicArticles);

  return (
    <div className="help-view">
      <TopicHeader onHome={onHome} category={category} description={helpCategoryDescriptions[category]} articleCount={topicArticles.length} faqCount={topicFaqs.length} />
      {groups.map((group) => (
        <KindGroup key={group.kind} title={helpKindGroupTitle[group.kind]} articles={group.articles} onOpenArticle={onOpenArticle} />
      ))}
      <FaqList key={category} title={`Questions about ${category}`} faqs={topicFaqs} articles={helpArticles} onOpenArticle={onOpenArticle} headingLevel={3} />
    </div>
  );
}

function TopicHeader({ onHome, category, description, articleCount, faqCount }: { onHome: () => void; category: string; description?: string; articleCount: number; faqCount: number }) {
  return (
    <div className="help-view-header">
      <Breadcrumb onHome={onHome} category={category} />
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

function KindGroup({ title, articles, onOpenArticle }: { title: string; articles: HelpArticle[]; onOpenArticle: (id: string) => void }) {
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
      <ArticleRows articles={articles} onOpen={onOpenArticle} brief />
    </section>
  );
}

/** Every question, grouped under its topic. */
export function QuestionsView({ onHome, onOpenArticle }: { onHome: () => void; onOpenArticle: (id: string) => void }) {
  return (
    <div className="help-view">
      <TopicHeader onHome={onHome} category={HELP_QUESTIONS_TOPIC} description="Short answers, by topic. Each links to the guide with the full steps." articleCount={0} faqCount={helpFaqs.length} />
      {faqsByCategory(helpFaqs).map((group) => (
        <FaqList key={group.category} title={group.category} faqs={group.faqs} articles={helpArticles} onOpenArticle={onOpenArticle} headingLevel={3} />
      ))}
    </div>
  );
}
