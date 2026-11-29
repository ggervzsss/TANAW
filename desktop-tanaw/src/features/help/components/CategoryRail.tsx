import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import type { HelpCategory } from "../model/help-articles";

type CategoryRailProps = {
  categories: HelpCategory[];
  totalArticles: number;
  /** The chosen topic, or null for All topics. */
  current: string | null;
  onSelect: (category: string | null) => void;
};

const GLIDE = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } as const;

/**
 * The topics: a compact list beside the guides on wide pages, a row of chips that scrolls
 * sideways on narrow ones. Each is its name and, quietly, how many guides it holds; the chosen
 * one takes a soft green tint that glides from the last choice.
 */
export function CategoryRail({ categories, totalArticles, current, onSelect }: CategoryRailProps) {
  const titleId = useId();
  const reduceMotion = useReducedMotion();
  const items = [{ name: null, label: "All topics", count: totalArticles }, ...categories.map((category) => ({ name: category.name, label: category.name, count: category.articleCount }))];
  return (
    <nav className="help-rail help-sidebar" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        Topics
      </h2>
      <LayoutGroup id="help-topics">
        <ul className="help-topics" role="list">
          {items.map(({ name, label, count }) => {
            const selected = name === current;
            return (
              <li key={label}>
                <button type="button" onClick={() => onSelect(name)} aria-current={selected ? "true" : undefined} className="help-topic">
                  {selected && <motion.span layoutId="help-topic-highlight" className="help-topic-highlight" transition={reduceMotion ? { duration: 0 } : GLIDE} aria-hidden="true" />}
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
      </LayoutGroup>
    </nav>
  );
}
