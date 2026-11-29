import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router-dom";
import type { UserRole } from "@/shared/types/role.types";
import { categoryDescription } from "../data/support";
import {
  HELP_QUESTIONS_TOPIC,
  articlesByKind,
  faqsByCategory,
  featuredFaqs,
  helpKindGroupTitle,
  startHereArticles,
  type HelpArticle,
  type HelpCategory,
  type HelpFaq,
} from "../model/helpArticles";
import { ArticleRows, StartHere } from "./ArticleRows";
import { FaqList } from "./FaqList";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many guides a topic shows in All topics before "See all". */
const GROUP_PREVIEW = 4;
/** How many common problems and questions the home shows before "See all". */
const COMMON_PREVIEW = 6;
const FAQ_PREVIEW = 8;

type TopicViewProps = {
  role: UserRole;
  category: string | null;
  categories: HelpCategory[];
  articles: HelpArticle[];
  faqs: HelpFaq[];
  articlePath: (id: string) => string;
  onSelectCategory: (category: string) => void;
};

/** All topics (category null), or one topic: its guides grouped by kind, then its questions. */
export function TopicView({ role, category, categories, articles, faqs, articlePath, onSelectCategory }: TopicViewProps) {
  if (!category) return <AllTopics role={role} categories={categories} articles={articles} faqs={faqs} articlePath={articlePath} onSelectCategory={onSelectCategory} />;

  const topicArticles = articles.filter((article) => article.category === category);
  const topicFaqs = faqs.filter((faq) => faq.category === category);
  // A long topic leads with the guides to read first; a short one is its own list.
  const start = topicArticles.length > 5 ? startHereArticles(topicArticles.filter((article) => article.recommended), 4) : [];
  const groups = articlesByKind(topicArticles.filter((article) => !start.includes(article)));
  const description = categoryDescription(category, role);

  return (
    <div className="help-view">
      <TopicHeader category={category} description={description} articleCount={topicArticles.length} faqCount={topicFaqs.length} />
      {start.length > 0 && <StartHereSection articles={start} articlePath={articlePath} title={`Start here in ${category}`} level={3} />}
      {groups.map((group) => (
        <KindGroup key={group.kind} title={helpKindGroupTitle[group.kind]} articles={group.articles} articlePath={articlePath} />
      ))}
      <FaqList key={category} title={`Questions about ${category}`} faqs={topicFaqs} articles={articles} articlePath={articlePath} headingLevel={3} />
    </div>
  );
}

function TopicHeader({ category, description, articleCount, faqCount }: { category: string; description?: string; articleCount: number; faqCount: number }) {
  return (
    <div className="help-view-header">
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

function StartHereSection({ articles, articlePath, title, lede, level = 2 }: { articles: HelpArticle[]; articlePath: (id: string) => string; title: string; lede?: string; level?: 2 | 3 }) {
  const titleId = useId();
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section className="help-section" aria-labelledby={titleId}>
      <div className="help-section-header">
        <div className="help-section-heading help-section-heading--stack">
          <Heading id={titleId} className="help-section-title">
            {title}
          </Heading>
          {lede && <p className="help-section-lede">{lede}</p>}
        </div>
      </div>
      <StartHere articles={articles} articlePath={articlePath} titleId={titleId} />
    </section>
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
        </div>
      </div>
      <ArticleRows articles={articles} articlePath={articlePath} columns />
    </section>
  );
}

const roleStartLede: Partial<Record<UserRole, string>> = {
  admin: "Read these first: they cover the pages and figures an Admin uses most.",
  it: "Read these first: they cover the work that reaches IT most often.",
  staff: "Read these first: they cover each month's report review from start to finish.",
};

type AllTopicsProps = Omit<TopicViewProps, "category">;

/** The home: what to read first, every topic with its first guides, common problems, and questions. */
function AllTopics({ role, categories, articles, faqs, articlePath, onSelectCategory }: AllTopicsProps) {
  const browseId = useId();
  const commonId = useId();
  const start = startHereArticles(articles, 4);
  const common = articles.filter((article) => article.commonIssue && !start.includes(article));
  const shownCommon = common.slice(0, COMMON_PREVIEW);
  const questions = featuredFaqs(faqs, FAQ_PREVIEW);

  return (
    <div className="help-view">
      {start.length > 0 && <StartHereSection articles={start} articlePath={articlePath} title="Start here" lede={roleStartLede[role]} />}

      <section className="help-section" aria-labelledby={browseId}>
        <div className="help-section-header">
          <div className="help-section-heading">
            <h2 id={browseId} className="help-section-title">
              Browse by topic
            </h2>
          </div>
        </div>
        <div className="help-groups">
          {categories
            .filter((item) => item.articleCount > 0)
            .map((item) => (
              <TopicGroup
                key={item.name}
                category={item.name}
                articles={articles.filter((article) => article.category === item.name)}
                articlePath={articlePath}
                onSeeAll={() => onSelectCategory(item.name)}
              />
            ))}
        </div>
      </section>

      {shownCommon.length > 0 && (
        <section className="help-section" aria-labelledby={commonId}>
          <div className="help-section-header">
            <div className="help-section-heading">
              <h2 id={commonId} className="help-section-title">
                Common problems
              </h2>
            </div>
          </div>
          <ArticleRows articles={shownCommon} articlePath={articlePath} columns compact />
        </section>
      )}

      <FaqList
        key="all"
        title="Frequently asked questions"
        faqs={questions}
        articles={articles}
        articlePath={articlePath}
        footer={
          faqs.length > questions.length ? (
            <button type="button" className="help-quiet-button help-more" onClick={() => onSelectCategory(HELP_QUESTIONS_TOPIC)}>
              See all {faqs.length} questions
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ) : null
        }
      />
    </div>
  );
}

function TopicGroup({ category, articles, articlePath, onSeeAll }: { category: string; articles: HelpArticle[]; articlePath: (id: string) => string; onSeeAll: () => void }) {
  const titleId = useId();
  const shown = articles.slice(0, GROUP_PREVIEW);
  return (
    <section className="help-group" aria-labelledby={titleId}>
      <h3 id={titleId} className="help-group-title">
        {category}
      </h3>
      <ul className="help-group-list" role="list">
        {shown.map((article) => (
          <li key={article.id}>
            <Link to={articlePath(article.id)} className="help-group-item">
              {article.title}
            </Link>
          </li>
        ))}
      </ul>
      {articles.length > shown.length && (
        <button type="button" className="help-quiet-button help-more" onClick={onSeeAll}>
          See all {articles.length}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/** Every question the reader's role has, grouped under its topic. */
export function QuestionsView({ faqs, articles, articlePath }: { faqs: HelpFaq[]; articles: HelpArticle[]; articlePath: (id: string) => string }) {
  const groups = faqsByCategory(faqs);
  return (
    <div className="help-view">
      <TopicHeader category={HELP_QUESTIONS_TOPIC} description="Short answers to what people ask most, by topic. Each links to the guide with the full steps." articleCount={0} faqCount={faqs.length} />
      {groups.map((group) => (
        <FaqList key={group.category} title={group.category} faqs={group.faqs} articles={articles} articlePath={articlePath} headingLevel={3} />
      ))}
    </div>
  );
}
