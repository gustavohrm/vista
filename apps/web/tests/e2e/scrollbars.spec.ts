import { expect, test } from "./test";

// Headless Chromium hides scrollbars unless told otherwise, which would measure every bar as 0px.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test("draws its own scrollbar in Chromium rather than the platform's", async ({ page }) => {
  await page.goto("/app/");
  const bar = await page.evaluate(() => {
    const box = document.createElement("div");
    box.style.cssText = "width: 100px; height: 100px; overflow: scroll";
    document.body.append(box);
    const style = getComputedStyle(box);
    const result = {
      color: style.scrollbarColor,
      width: style.scrollbarWidth,
      gutter: box.offsetWidth - box.clientWidth,
    };
    box.remove();
    return result;
  });
  // Given `scrollbar-color` or `scrollbar-width`, Chromium paints the platform's bar instead of the
  // `::-webkit-scrollbar` parts, and WebView2 on Windows draws that bar with arrow buttons.
  expect(bar).toEqual({ color: "auto", width: "auto", gutter: 10 });
});
