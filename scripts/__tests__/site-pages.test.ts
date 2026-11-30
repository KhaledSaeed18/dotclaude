/**
 * Unit tests for the pure helpers in site-pages.ts. They are plain string
 * transforms, so they are imported directly rather than run through gen.
 */

import { describe, expect, it } from "vitest";
import { absolutizeLinks, demoteHeadings, headingsOf } from "../site-pages.js";

describe("headingsOf", () => {
  it("decodes the entities marked emits so callers escape once", () => {
    const [h] = headingsOf('<h2 id="a">It&#39;s &amp; &lt;b&gt; &quot;x&quot;</h2>');
    expect(h?.text).toBe('It\'s & <b> "x"');
  });
});

describe("demoteHeadings", () => {
  it("demotes headings but leaves comments inside fenced code alone", () => {
    const body = ["# Title", "", "```bash", "# a comment", "```", "", "### Deep"].join("\n");
    expect(demoteHeadings(body)).toBe(
      ["### Title", "", "```bash", "# a comment", "```", "", "##### Deep"].join("\n"),
    );
  });

  it("handles tilde fences and a longer fence containing a shorter one", () => {
    const body = ["~~~", "# x", "~~~", "````", "```", "# y", "```", "````", "# z"].join("\n");
    expect(demoteHeadings(body)).toBe(
      ["~~~", "# x", "~~~", "````", "```", "# y", "```", "````", "### z"].join("\n"),
    );
  });
});

describe("absolutizeLinks", () => {
  const base = "https://example.com/o/r/blob/main/skills/x/y";

  it("rewrites relative targets and keeps absolute, anchor and root links", () => {
    const md =
      "[a](reference/fields.md) [b](./c.md) [c](https://e.com) [d](#top) [e](/abs) [f](mailto:x@y.z)";
    expect(absolutizeLinks(md, base)).toBe(
      `[a](${base}/reference/fields.md) [b](${base}/c.md) [c](https://e.com) [d](#top) [e](/abs) [f](mailto:x@y.z)`,
    );
  });

  it("leaves links inside inline code untouched", () => {
    const md = "use `![c](figures/x.png)` then [a](x.md)";
    expect(absolutizeLinks(md, base)).toBe(`use \`![c](figures/x.png)\` then [a](${base}/x.md)`);
  });

  it("leaves links inside fenced code untouched", () => {
    const md = "```\n[a](x.md)\n```";
    expect(absolutizeLinks(md, base)).toBe(md);
  });
});
