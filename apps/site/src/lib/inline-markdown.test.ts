import { describe, expect, it } from "vitest";

import { renderInline } from "./inline-markdown";

describe("renderInline", () => {
  it("renders code spans, links, strong, and emphasis", () => {
    expect(
      renderInline("Press `Ctrl+K` in **Settings**, _once_. ([#53](https://github.com/gustavohrm/vista/issues/53))"),
    ).toBe(
      'Press <code>Ctrl+K</code> in <strong>Settings</strong>, <em>once</em>. (<a href="https://github.com/gustavohrm/vista/issues/53">#53</a>)',
    );
  });

  it("keeps a link whose text is a code span", () => {
    expect(renderInline("See [`latest.json`](/releases/latest.json).")).toBe(
      'See <a href="/releases/latest.json"><code>latest.json</code></a>.',
    );
  });

  it("escapes markup, so an entry can't add any", () => {
    expect(renderInline('A <script>alert("x")</script> & `<b>`')).toBe(
      "A &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; <code>&lt;b&gt;</code>",
    );
  });

  it("drops a link to anything but https or the site, keeping its text", () => {
    expect(renderInline("[run](javascript:void0) and [old](http://example.com) and [far](//example.com)")).toBe(
      "run and old and far",
    );
  });

  it("leaves underscores and asterisks inside words alone", () => {
    expect(renderInline("Set snake_case_name and 2*3*4.")).toBe("Set snake_case_name and 2*3*4.");
  });
});
