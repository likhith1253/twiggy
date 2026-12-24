/** The same three timings and two curves as in styles.css. */
export const QUICK = 140;
export const MOVE = 320;
export const TRAVEL = 650;
export const OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const SETTLE = "cubic-bezier(0.3, 1.5, 0.5, 1)";

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
};

/** Throws a copy of a dish's drawing into the tiffin that is on screen now. */
export function flyToTiffin(dishId: string) {
  if (still()) return;
  // On a phone the first dish also brings in the cart bar, which needs a frame to appear.
  requestAnimationFrame(() => throwDish(dishId));
}

function throwDish(dishId: string) {
  const target = [...document.querySelectorAll("[data-tiffin]")].find(onScreen);
  const source = [...document.querySelectorAll(`[data-dish="${CSS.escape(dishId)}"] svg.art-dish`)].find(onScreen);
  if (!target) return;
  const land = () => target.animate({ scale: ["1", "1.12 0.9", "1"] }, { duration: MOVE, easing: SETTLE });
  if (!source) return void land();

  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const size = Math.min(from.width, 140);
  // The outer box moves sideways and the inner one up and down, which together make an arc.
  const outer = document.createElement("div");
  const inner = document.createElement("div");
  outer.className = "flight";
  outer.style.cssText = `left:${from.x + (from.width - size) / 2}px;top:${from.y + (from.height - size) / 2}px;width:${size}px;height:${size}px`;
  inner.append(source.cloneNode(true));
  outer.append(inner);
  document.body.append(outer);
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height * 0.4 - (from.y + from.height / 2);
  const peak = Math.min(0, dy) - 70;
  outer.animate({ translate: ["0 0", `${dx}px 0`] }, { duration: TRAVEL, easing: "linear", fill: "forwards" });
  const drop = inner.animate(
    [
      { transform: "translateY(0) scale(1)", easing: "cubic-bezier(0.3, 0.7, 0.6, 1)" },
      { transform: `translateY(${peak}px) scale(0.8) rotate(-8deg)`, offset: 0.45, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" },
      { transform: `translateY(${dy}px) scale(0.2) rotate(6deg)` },
    ],
    { duration: TRAVEL, fill: "forwards" },
  );
  drop.onfinish = drop.oncancel = () => {
    outer.remove();
    land();
  };
}
