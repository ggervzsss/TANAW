import type { HelpArticle } from "../model/helpArticles";
import { adminArticles } from "./adminArticles";
import { itArticles } from "./itArticles";
import { sharedArticles } from "./sharedArticles";
import { staffArticles } from "./staffArticles";

/** Every Help Center article. Each role reads the ones that name it; see articlesForRole. */
export const helpArticles: HelpArticle[] = [...adminArticles, ...itArticles, ...staffArticles, ...sharedArticles];
