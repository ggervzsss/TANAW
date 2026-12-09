import { expect, test } from "@playwright/test";
import { mlResponse, mockMlRequest } from "./support/preload";
import { defaultEnterpriseUser, signIn } from "./support/session";

test("while the camera service starts, the page shows only its own skeleton screen, kept until the page arrives", async ({ page }) => {
  let releaseContext = () => {};
  const contextReleased = new Promise<void>((resolve) => {
    releaseContext = resolve;
  });
  await signIn(page, async () => {
    await mockMlRequest(page, "/context/enterprise", async () => {
      await contextReleased;
      return mlResponse({ status: 200, body: JSON.stringify({ enterprise_id: defaultEnterpriseUser.enterpriseId, enterprise_name: defaultEnterpriseUser.enterpriseName }) });
    });
  });

  const skeleton = page.getByRole("status", { name: "Loading dashboard" });
  await expect(skeleton).toBeVisible();
  await expect(page.getByText("Starting the local camera service")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  // Counts skeleton screens put up from here on: the one already up must carry on into the page's
  // own load rather than give way to another.
  await page.evaluate(() => {
    const added = { count: 0 };
    (window as unknown as { __e2eSkeletonScreensAdded: typeof added }).__e2eSkeletonScreensAdded = added;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(".tanaw-skeleton-screen") || node.querySelector(".tanaw-skeleton-screen"))) added.count += 1;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });

  releaseContext();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(skeleton).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __e2eSkeletonScreensAdded: { count: number } }).__e2eSkeletonScreensAdded.count)).toBe(0);
});
