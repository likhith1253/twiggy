import { memo } from "react";
import { CoveredDish, labels, type Label } from "./dishes";
import { Printed } from "./label";
import { CHILLI, HALDI, SKY } from "./parts";

const unknown: Label = { field: SKY, mark: HALDI, frame: CHILLI, backdrop: "zigzag", Drawing: CoveredDish };

/** "Veg Thali (Coastal) (Large)" is drawn as "Veg Thali". */
const baseName = (name: string) => name.replace(/\s*\(.*$/, "").trim();

/** A matchbox label for one dish. Decorative: the page writes the name in text next to it. */
export const DishArt = memo(function DishArt({ name, className = "" }: { name: string; className?: string }) {
  const { Drawing, ...print } = Object.hasOwn(labels, baseName(name)) ? labels[baseName(name)]! : unknown;
  return (
    <svg className={`art-dish ${className}`} viewBox="0 0 240 240" aria-hidden="true">
      <Printed {...print} />
      <Drawing />
    </svg>
  );
});
