import { useState } from "react";
import { activityPageOf, ACTIVITY_PAGE_SIZE } from "../model/recentActivity";

export type LinkedActivityPage = {
  /** The activity open in the address (`?activity=<id>`), or null. */
  id: string | null;
  /** Where that activity sits in the sorted list, or -1 while it is not there (still loading, or filtered out). */
  index: number;
  /** The page shown now, and how to show another. */
  page: number;
  setPage: (page: number) => void;
  pageSize?: number;
};

/**
 * Shows the page that holds the open activity once its record is in the list: a link from another
 * screen, a notification, or Previous and Next in the drawer never opens a row the reader cannot
 * see, and closing it can return focus to that row. It moves the page once for each activity, so
 * the reader can still page away from it, sort, or filter while it stays open.
 */
export function useLinkedActivityPage({ id, index, page, setPage, pageSize = ACTIVITY_PAGE_SIZE }: LinkedActivityPage) {
  const [shown, setShown] = useState<string | null>(null);
  // Adjusting state while rendering, as React suggests, so the right page is the first one drawn.
  if (!id && shown !== null) setShown(null);
  if (id && index >= 0 && shown !== id) {
    setShown(id);
    const linkedPage = activityPageOf(index, pageSize);
    if (linkedPage !== page) setPage(linkedPage);
  }
}
