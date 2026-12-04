import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

type Data = {
  types: Array<{ type: string; label: string; count: number }>;
  plugins: Array<{ name: string; items: string[] }>;
  items: Array<{
    key: string;
    name: string;
    type: string;
    category: string;
    plugins: string[];
    summary?: string;
  }>;
};

const data: Data = JSON.parse(readFileSync("site/data.json", "utf8"));
const total = data.items.length;

/** Rows the app rendered (the pre-rendered list is hidden once it boots). */
const rows = (page: Page) => page.locator("#groups .row-link");

async function ready(page: Page) {
  await expect(page.locator("body")).toHaveAttribute("data-ready", "");
}

test.describe("catalog", () => {
  test("lists every item, grouped by category, with the live count", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await expect(page.locator("#summary")).toHaveText(`${total} items`);
    await expect(rows(page)).toHaveCount(total);
    const categories = [...new Set(data.items.map((i) => i.category))].length;
    await expect(page.locator("#groups .group-head")).toHaveCount(categories);
    // Every row links to the item's own page.
    const first = rows(page).first();
    await expect(first).toHaveAttribute("href", /^\/(skill|agent|command|hook)\/[a-z0-9-]+\/$/);
  });

  test("works without JavaScript: the pre-rendered rows are the whole catalog", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("#rows .row-link")).toHaveCount(total);
    await expect(page.locator("h1")).toContainText("Claude Code extensions");
    await context.close();
  });

  test("search ranks name matches first and keeps the query in the URL", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await page.locator("#search").fill("review");
    await expect(page).toHaveURL(/\?q=review$/);
    const names = await rows(page).locator(".row-name").allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(names[0]?.toLowerCase()).toContain("review");
    // Ranked results are one flat list, not grouped.
    await expect(page.locator("#groups .group-head")).toHaveCount(0);
    await expect(page.locator("#summary")).toHaveText(new RegExp(`^\\d+ of ${total} items$`));
    await expect(page.locator("mark").first()).toBeVisible();
  });

  test("a query in the URL is applied on load", async ({ page }) => {
    await page.goto("/?q=citation&type=hook");
    await ready(page);
    await expect(page.locator("#search")).toHaveValue("citation");
    await expect(page.locator("#filter-type button[aria-pressed='true']")).toHaveAttribute(
      "data-value",
      "hook",
    );
    const types = await rows(page).evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-type")),
    );
    expect(types.every((t) => t === "hook")).toBe(true);
  });

  test("the type tabs, category and plugin selects filter and compose", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const skills = data.types.find((t) => t.type === "skill")?.count ?? 0;
    await page.locator("#filter-type button[data-value='skill']").click();
    await expect(page).toHaveURL(/\?type=skill$/);
    await expect(rows(page)).toHaveCount(skills);

    const category = data.items.find((i) => i.type === "skill")?.category ?? "";
    await page.locator("#filter-category").selectOption(category);
    const expected = data.items.filter((i) => i.type === "skill" && i.category === category).length;
    await expect(rows(page)).toHaveCount(expected);
    await expect(page).toHaveURL(new RegExp(`type=skill&category=${category}`));

    // Counts in the other controls answer "what if I picked this instead".
    const all = page.locator("#filter-type button[data-value='']");
    const inCategory = data.items.filter((i) => i.category === category).length;
    await expect(all.locator(".n")).toHaveText(String(inCategory));

    await page.locator("#clear").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(total);
  });

  test("filtering by plugin shows exactly that plugin's items", async ({ page }) => {
    const plugin = data.plugins[0];
    if (!plugin) test.skip();
    await page.goto(`/?plugin=${plugin?.name}`);
    await ready(page);
    await expect(rows(page)).toHaveCount(plugin?.items.length ?? 0);
  });

  test("sorting by name flattens the groups; by type groups by type", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await page.locator("#sort").selectOption("name");
    await expect(page).toHaveURL(/sort=name$/);
    await expect(page.locator("#groups .group-head")).toHaveCount(0);
    const names = await rows(page).locator(".row-name").allTextContents();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

    await page.locator("#sort").selectOption("type");
    const present = data.types.filter((t) => t.count > 0).length;
    await expect(page.locator("#groups .group-head")).toHaveCount(present);
  });

  test("nothing matching shows the empty state with a working reset", async ({ page }) => {
    await page.goto("/?q=zzzz-no-such-item");
    await ready(page);
    await expect(page.locator("#empty")).toBeVisible();
    await page.locator("#empty-reset").click();
    await expect(page.locator("#empty")).toBeHidden();
    await expect(rows(page)).toHaveCount(total);
  });

  test("keyboard: slash focuses search, arrows walk the rows, escape clears", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "no hardware keyboard on the phone profile");
    await page.goto("/");
    await ready(page);
    await page.keyboard.press("/");
    await expect(page.locator("#search")).toBeFocused();
    await page.keyboard.type("git");
    await page.keyboard.press("ArrowDown");
    await expect(rows(page).first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(rows(page).nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(page.locator("#search")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#search")).toHaveValue("");
    await expect(page).toHaveURL(/\/$/);
  });

  test("back and forward restore earlier filters", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await page.locator("#filter-type button[data-value='agent']").click();
    await page.locator("#filter-type button[data-value='hook']").click();
    await page.goBack();
    await expect(page.locator("#filter-type button[aria-pressed='true']")).toHaveAttribute(
      "data-value",
      "agent",
    );
    await page.goForward();
    await expect(page.locator("#filter-type button[aria-pressed='true']")).toHaveAttribute(
      "data-value",
      "hook",
    );
  });
});

test.describe("filter counts and focus", () => {
  test("plugin counts ignore the selected plugin", async ({ page }) => {
    const [first, second] = data.plugins;
    expect(first && second).toBeTruthy();
    await page.goto("/");
    await ready(page);
    await page.locator("#filter-plugin").selectOption(first?.name ?? "");
    const option = page.locator(`#filter-plugin option[value='${second?.name}']`);
    await expect(option).toHaveText(`${second?.name} (${second?.items.length})`);
  });

  test("pressing a type button keeps keyboard focus on it", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await page.locator("#filter-type button[data-value='hook']").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#filter-type button[data-value='hook']")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-value"))).toBe(
      "hook",
    );
  });
});

test.describe("legacy hash links", () => {
  test("an old item deep link opens the item's page", async ({ page }) => {
    const item = data.items[0];
    await page.goto(`/#/${item?.key}`);
    await expect(page).toHaveURL(new RegExp(`/${item?.key}/$`));
    await expect(page.locator("h1")).toHaveText(item?.name ?? "");
  });

  test("old section hashes go to their pages and old filters to the query", async ({ page }) => {
    await page.goto("/#/plugins");
    await expect(page).toHaveURL(/\/plugins\/$/);
    await page.goto("/#/install");
    await expect(page).toHaveURL(/\/install\/$/);
    await page.goto("/#/?type=hook&q=guard");
    await expect(page).toHaveURL(/\/\?type=hook&q=guard$/);
    await ready(page);
    await expect(page.locator("#search")).toHaveValue("guard");
  });

  test("hash links never redirect off the site", async ({ page, baseURL }) => {
    const host = new URL(baseURL ?? "http://127.0.0.1:4173").host;
    for (const hash of [
      "#//evil.example",
      "#/\\evil.example",
      "#/https://evil.example",
      "#/..//evil.example",
    ]) {
      await page.goto(`/${hash}`);
      await page.waitForLoadState("load");
      expect(new URL(page.url()).host).toBe(host);
    }
  });
});

test.describe("chrome", () => {
  test("copy buttons write the command to the clipboard", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are chromium-only in tests");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    const block = page.locator(".hero .command").first();
    await block.locator(".copy").click();
    await expect(block.locator(".copy")).toHaveText("Copied");
    await expect(block.locator(".copy")).toHaveAttribute("aria-label", "Copied");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toBe("/plugin marketplace add KhaledSaeed18/dotclaude");
  });

  test("the theme toggle switches and persists", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const toggle = page.locator(".theme-toggle");
    if (await page.locator(".menu-toggle").isVisible()) await page.locator(".menu-toggle").click();
    const before = (await html.getAttribute("data-theme")) ?? "";
    await toggle.click();
    const after = await html.getAttribute("data-theme");
    expect(after).toMatch(/^(light|dark)$/);
    expect(after).not.toBe(before);
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", after ?? "");
  });

  test("the menu opens on small screens and closes with escape", async ({ page, isMobile }) => {
    test.skip(!isMobile, "the menu button only exists on narrow viewports");
    await page.goto("/");
    const toggle = page.locator(".menu-toggle");
    await expect(toggle).toBeVisible();
    await expect(page.locator("#site-nav")).toBeHidden();
    await toggle.click();
    await expect(page.locator("#site-nav")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("#site-nav")).toBeHidden();
  });

  test("the 404 page has a working menu and a labelled search", async ({ page, isMobile }) => {
    await page.goto("/404.html");
    await expect(page.getByLabel("Search the catalog")).toBeVisible();
    test.skip(!isMobile, "the menu button only exists on narrow viewports");
    await page.locator(".menu-toggle").click();
    await expect(page.getByRole("link", { name: "Catalog" })).toBeVisible();
  });

  test("no page logs a console error", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    for (const url of [
      "/",
      "/plugins/",
      "/install/",
      `/${data.items[0]?.key}/`,
      "/hooks/",
      "/category/",
      "/category/security/",
      "/404.html",
    ]) {
      await page.goto(url);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("item page", () => {
  const item = data.items.find((i) => i.plugins.length > 0) ?? data.items[0];

  test("shows both install routes, the files, the contents and its siblings", async ({ page }) => {
    await page.goto(`/${item?.key}/`);
    await expect(page.locator("h1")).toHaveText(item?.name ?? "");
    await expect(page.locator(".install-way")).toHaveCount(2);
    await expect(page.locator(".install-way .command")).toContainText([
      "/plugin marketplace add KhaledSaeed18/dotclaude",
    ]);
    await expect(page.locator(".targets li").first()).toContainText(".claude/");
    await expect(page.locator(".prose")).toBeVisible();
    await expect(page.locator(".pager a[rel='prev']")).toBeVisible();
    await expect(page.locator(".pager a[rel='next']")).toBeVisible();
    // Breadcrumbs lead to the type and category hubs.
    await expect(page.locator(".breadcrumb a").nth(1)).toHaveAttribute("href", `/${item?.type}s/`);
    await expect(page.locator(".breadcrumb a").nth(2)).toHaveAttribute(
      "href",
      `/category/${item?.category}/`,
    );
    if (item && item.plugins.length > 0) {
      await expect(
        page.locator(".side-block", { hasText: `Also in ${item.plugins[0]}` }),
      ).toBeVisible();
    }
  });

  test("a summarized item keeps its full description", async ({ page }) => {
    const guard = data.items.find((i) => i.name === "command-guard");
    await page.goto(`/${guard?.key}/`);
    await expect(page.locator(".doc-head .lede")).toHaveText(
      "Blocks catastrophic shell commands before they run.",
    );
    await expect(page.locator(".doc-head .doc-desc")).toContainText(
      "A PreToolUse hook that blocks catastrophic Bash commands before they run",
    );
  });

  test("an item without a summary shows its description once", async ({ page }) => {
    const plain = data.items.find((i) => !i.summary);
    test.skip(!plain, "every item has a summary");
    await page.goto(`/${plain?.key}/`);
    await expect(page.locator(".doc-head .doc-desc")).toHaveCount(0);
    await expect(page.locator(".doc-head .lede")).toContainText("Use when");
  });

  test("an item named in another item's text links to it", async ({ page }) => {
    // lit-review-synthesis mentions `paper-reader`, a skill.
    const reader = data.items.find((i) => i.name === "paper-reader");
    await page.goto("/skill/lit-review-synthesis/");
    await expect(page.locator(`.prose a[href="/${reader?.key}/"]`).first()).toBeVisible();
  });

  test("the table of contents jumps to headings in the manifest", async ({ page }) => {
    await page.goto(`/${item?.key}/`);
    const toc = page.locator(".toc a");
    if ((await toc.count()) === 0) test.skip();
    const href = (await toc.first().getAttribute("href")) ?? "";
    await expect(page.locator(href)).toHaveCount(1);
  });
});

test.describe("plugin pages", () => {
  test("the index lists every plugin as a card with an install command", async ({ page }) => {
    await page.goto("/plugins/");
    await expect(page.locator(".card")).toHaveCount(data.plugins.length);
    await expect(page.locator(".card .command").first()).toContainText("/plugin install ");
  });

  test("a plugin page lists all of its items", async ({ page }) => {
    const plugin = data.plugins[0];
    await page.goto(`/plugins/${plugin?.name}/`);
    await expect(page.locator(".doc-main .doc-list li")).toHaveCount(plugin?.items.length ?? 0);
    await expect(page.locator("h1")).toHaveText(plugin?.name ?? "");
  });

  test("a plugin page says what each item does and when it fires", async ({ page }) => {
    const plugin = data.plugins[0];
    const first = data.items.find((item) => item.key === plugin?.items[0]);
    await page.goto(`/plugins/${plugin?.name}/`);
    const entry = page.locator(".doc-main .doc-list li").first();
    await expect(entry.locator(".desc").first()).toHaveText(first?.summary ?? "");
    await expect(entry.locator(".desc")).toHaveCount(2);
    await expect(entry.locator(".desc").nth(1)).toContainText("Use ");
  });

  test("the sitemap dates every page", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    const urls = xml.match(/<url>/g)?.length ?? 0;
    expect(urls).toBeGreaterThan(data.items.length);
    expect(xml.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)?.length).toBe(urls);
  });

  test("the install guide has both routes, the comparison and a type explainer", async ({
    page,
  }) => {
    await page.goto("/install/");
    await expect(page.locator(".ways .card")).toHaveCount(2);
    await expect(page.locator(".compare tbody tr")).toHaveCount(6);
    await expect(page.locator(".types .card")).toHaveCount(data.types.length);
    await expect(page.locator(".faq details")).toHaveCount(5);
  });
});

test.describe("guides", () => {
  test("the index links each guide and the footer links the index", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('footer a[href="/guides/"]')).toHaveCount(1);
    await page.goto("/guides/");
    await expect(page.locator("h1")).toHaveText("Guides");
    await page.locator(".doc-list a").first().click();
    await expect(page).toHaveURL(/\/guides\/[a-z0-9-]+\/$/);
  });

  test("a guide has a contents list, links its items and is linked back", async ({ page }) => {
    await page.goto("/guides/claude-code-hook-security/");
    await expect(page.locator("h1")).toContainText("Claude Code hook security");
    const toc = page.locator(".toc a");
    expect(await toc.count()).toBeGreaterThan(3);
    const target = await toc.first().getAttribute("href");
    await expect(page.locator(target ?? "#missing")).toHaveCount(1);
    await expect(page.locator('.prose a[href="/hook/smart-approve/"]').first()).toBeVisible();
    await expect(page.locator('.prose a[href="#limits-you-should-know"]')).toHaveCount(1);
    await expect(page.locator("#limits-you-should-know")).toHaveCount(1);

    await page.goto("/hook/smart-approve/");
    await expect(
      page.locator('.doc-side a[href$="/guides/claude-code-hook-security/"]'),
    ).toHaveCount(1);
  });
});

test.describe("hub pages", () => {
  test("a type hub lists every item of that type", async ({ page }) => {
    await page.goto("/hooks/");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Claude Code Hooks");
    const hooks = data.items.filter((i) => i.type === "hook");
    await expect(page.locator("main .doc-list li")).toHaveCount(hooks.length);
    await expect(page.locator("main .doc-list li a").first()).toHaveAttribute("href", /\/hook\//);
  });

  test("a category hub lists every item in that category", async ({ page }) => {
    await page.goto("/category/security/");
    await expect(page.locator("h1")).toHaveCount(1);
    const members = data.items.filter((i) => i.category === "security");
    await expect(page.locator("main .doc-list li")).toHaveCount(members.length);
    for (const member of members) {
      await expect(page.locator(`main .doc-list a[href$="/${member.key}/"]`)).toHaveCount(1);
    }
  });

  test("the category index links every category once", async ({ page }) => {
    await page.goto("/category/");
    await expect(page.locator("h1")).toHaveCount(1);
    const categories = new Set(data.items.map((i) => i.category));
    await expect(page.locator("main .doc-list li")).toHaveCount(categories.size);
  });

  test("the footer links to every hub", async ({ page }) => {
    for (const url of ["/", "/hooks/"]) {
      await page.goto(url);
      for (const href of ["/skills/", "/agents/", "/commands/", "/hooks/", "/category/"]) {
        await expect(page.locator(`footer a[href="${href}"]`)).toHaveCount(1);
      }
    }
  });
});

test.describe("not found", () => {
  test("offers a search that lands on the catalog", async ({ page }) => {
    await page.goto("/404.html");
    await page.locator("input[name='q']").fill("hook");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/\?q=hook$/);
    await ready(page);
    await expect(page.locator("#search")).toHaveValue("hook");
  });
});
