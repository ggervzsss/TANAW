import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { getRoleHelpPath } from "@/app/routers/roleRoutes";
import { routes } from "@/app/routers/routes";
import type { UserRole } from "@/shared/types/role.types";
import { HelpArticleView } from "../components/HelpArticleView";
import { HelpHome } from "../components/HelpHome";
import { helpArticles } from "../data/articles";
import { helpFaqs } from "../data/faqs";
import { helpPortalGuide, helpSupport } from "../data/support";
import { articlesForRole, faqsForRole } from "../model/helpArticles";
import "../help-center.css";

const portalNames: Partial<Record<UserRole, string>> = { admin: "Admin portal", it: "IT portal", staff: "Staff portal" };
const portalRoots: Partial<Record<UserRole, string>> = { admin: routes.admin.root, it: routes.it.root, staff: routes.staff.root };

export function HelpCenterPage({ role }: { role: UserRole }) {
  const { articleId } = useParams();
  const roleArticles = useMemo(() => articlesForRole(helpArticles, role), [role]);
  const roleFaqs = useMemo(() => faqsForRole(helpFaqs, role), [role]);
  const basePath = getRoleHelpPath(role);
  const articlePath = (id: string) => `${basePath}/${id}`;
  const support = role === "enterprise" ? undefined : helpSupport[role];
  const guide = role === "enterprise" ? undefined : helpPortalGuide[role];

  if (articleId) {
    const article = roleArticles.find((candidate) => candidate.id === articleId);
    return (
      <HelpArticleView
        key={articleId}
        article={article}
        roleArticles={roleArticles}
        faqs={roleFaqs}
        support={support}
        basePath={basePath}
        portalRoot={portalRoots[role] ?? ""}
        articlePath={articlePath}
      />
    );
  }
  return <HelpHome role={role} portalName={portalNames[role] ?? "portal"} articles={roleArticles} faqs={roleFaqs} support={support} guide={guide} basePath={basePath} articlePath={articlePath} />;
}
