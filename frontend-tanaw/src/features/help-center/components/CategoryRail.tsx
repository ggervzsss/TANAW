import type { HelpCategory } from "../model/helpArticles";
import { CategoryIcon } from "./helpIcons";

type CategoryRailProps = {
  categories: HelpCategory[];
  totalArticles: number;
  /** The chosen category, or null for All topics. */
  current: string | null;
  onSelect: (category: string | null) => void;
};

/**
 * The topics: a rail on the left on wide screens, a row that scrolls sideways on narrow ones.
 * Each shows its icon, name and how many guides it holds; the chosen one takes the green tint.
 */
export function CategoryRail({ categories, totalArticles, current, onSelect }: CategoryRailProps) {
  const items = [{ name: null, label: "All topics", count: totalArticles }, ...categories.map((category) => ({ name: category.name, label: category.name, count: category.articleCount }))];
  return (
    <nav className="help-rail" aria-labelledby="help-rail-title">
      <h2 id="help-rail-title" className="help-rail-title">
        Topics
      </h2>
      <ul className="help-topics" role="list">
        {items.map(({ name, label, count }) => {
          const selected = name === current;
          return (
            <li key={label}>
              <button type="button" onClick={() => onSelect(name)} aria-current={selected ? "true" : undefined} className="help-topic">
                <span className="help-topic-icon" aria-hidden="true">
                  <CategoryIcon category={name} size={17} />
                </span>
                <span className="help-topic-label">{label}</span>
                <span className="help-topic-count">
                  {count}
                  <span className="sr-only"> {count === 1 ? "guide" : "guides"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
