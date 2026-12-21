import { t } from "../../../i18n";
import { CALLOUT_TYPES, calloutTypeOf, type CalloutType } from "./callout-syntax";
import { isWithin, label, openMenu, setAttrs, type NodeViewFactory, type TranslationKey } from "./view-kit";

const NAMES: Record<CalloutType, TranslationKey> = {
  NOTE: "markdown.calloutNote",
  TIP: "markdown.calloutTip",
  IMPORTANT: "markdown.calloutImportant",
  WARNING: "markdown.calloutWarning",
  CAUTION: "markdown.calloutCaution",
};

/** Each type's icon, as literal markup so the icon build finds its class. */
function iconOf(type: CalloutType): string {
  switch (type) {
    case "NOTE":
      return '<i class="ic-info" aria-hidden="true"></i>';
    case "TIP":
      return '<i class="ic-lightbulb" aria-hidden="true"></i>';
    case "IMPORTANT":
      return '<i class="ic-message-square-warning" aria-hidden="true"></i>';
    case "WARNING":
      return '<i class="ic-triangle-alert" aria-hidden="true"></i>';
    case "CAUTION":
      return '<i class="ic-octagon-alert" aria-hidden="true"></i>';
  }
}

/**
 * Draws a callout as a box with its type's icon and name, which open a menu of the five types,
 * above its body. The marker is never text in the editor: the menu rewrites it, in upper case.
 */
export const createCalloutView: NodeViewFactory = (initialNode, view, getPos) => {
  let node = initialNode;
  let closeMenu: (() => void) | null = null;
  const dom = document.createElement("div");
  const head = document.createElement("div");
  const button = document.createElement("button");
  const icon = document.createElement("span");
  const name = document.createElement("span");
  const contentDOM = document.createElement("div");

  dom.className = "markdown-callout";
  head.className = "markdown-callout-head";
  head.setAttribute("contenteditable", "false");
  button.type = "button";
  button.className = "markdown-callout-type";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  icon.className = "markdown-callout-icon";
  button.append(icon, name);
  head.append(button);
  contentDOM.className = "markdown-callout-body";
  dom.append(head, contentDOM);

  const typeOf = () => calloutTypeOf(String(node.attrs.marker)) ?? "NOTE";
  const render = () => {
    const type = typeOf();
    dom.dataset.callout = type.toLowerCase();
    icon.innerHTML = iconOf(type);
    label(name, NAMES[type], "text");
  };
  render();

  button.addEventListener("click", () => {
    if (closeMenu && button.getAttribute("aria-expanded") === "true") {
      closeMenu();
      return;
    }
    const current = typeOf();
    closeMenu = openMenu(
      button,
      t("markdown.calloutType"),
      CALLOUT_TYPES.map((type) => ({
        label: t(NAMES[type]),
        icon: iconOf(type),
        isChecked: type === current,
        onSelect: () => {
          setAttrs(view, getPos, { marker: type });
          view.focus();
        },
      })),
    );
  });

  return {
    dom,
    contentDOM,
    update: (updated) => {
      if (updated.type !== node.type) {
        return false;
      }
      const isSame = updated.attrs.marker === node.attrs.marker;
      node = updated;
      if (!isSame) {
        render();
      }
      return true;
    },
    stopEvent: (event) => isWithin(head, event),
    ignoreMutation: (mutation) =>
      (mutation.type === "attributes" && mutation.target === dom) || head.contains(mutation.target),
    destroy: () => closeMenu?.(),
  };
};
