import { isWithin, label, type NodeViewFactory } from "./view-kit";

/**
 * Draws a toggle as a disclosure triangle beside its summary, with its body below. Whether the body
 * shows belongs to the view, never to the file: a toggle written `<details open>` starts shown, and
 * showing one doesn't add `open`.
 */
export const createToggleView: NodeViewFactory = (initialNode) => {
  let node = initialNode;
  let isShown = node.attrs.open === true;
  const dom = document.createElement("div");
  const button = document.createElement("button");
  const contentDOM = document.createElement("div");

  dom.className = "markdown-toggle";
  button.type = "button";
  button.className = "markdown-toggle-button";
  button.setAttribute("contenteditable", "false");
  // Written as markup, a fixed literal, so the icon build finds the tag and inlines its SVG.
  button.innerHTML = '<i class="ic-chevron-right" aria-hidden="true"></i>';
  contentDOM.className = "markdown-toggle-content";
  dom.append(button, contentDOM);

  const render = () => {
    dom.toggleAttribute("data-shown", isShown);
    button.setAttribute("aria-expanded", String(isShown));
    label(button, isShown ? "markdown.hideContent" : "markdown.showContent");
  };
  render();

  button.addEventListener("mousedown", (event) => {
    // Keeps the cursor where it was, rather than moving it to the button.
    event.preventDefault();
  });
  button.addEventListener("click", () => {
    isShown = !isShown;
    render();
  });

  return {
    dom,
    contentDOM,
    update: (updated) => {
      if (updated.type !== node.type) {
        return false;
      }
      node = updated;
      return true;
    },
    stopEvent: (event) => isWithin(button, event),
    ignoreMutation: (mutation) =>
      (mutation.type === "attributes" && mutation.target === dom) || button.contains(mutation.target),
  };
};
