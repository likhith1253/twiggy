import { useEffect, useRef, useState } from "react";
import { DishArt, Steam, Tiffin } from "../art";
import { Money, VegMark } from "../components/bits";
import { flyToTiffin, still, TRAVEL } from "../lib/motion";

const DROP = 3600; // when the dish leaves its label, after the last line has appeared

/** A real search from the demo menu, played once when it scrolls into view. */
export function Story() {
  const box = useRef<HTMLElement>(null);
  const [run, setRun] = useState(0); // 0: waiting to be seen
  const [filled, setFilled] = useState(still);
  const quiet = still();
  useEffect(() => {
    if (quiet) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setRun(1);
        seen.disconnect();
      },
      { threshold: 0.35 },
    );
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [quiet]);
  useEffect(() => {
    if (!run) return;
    setFilled(false);
    const fly = setTimeout(() => flyToTiffin("story"), DROP);
    const land = setTimeout(() => setFilled(true), DROP + TRAVEL);
    return () => {
      clearTimeout(fly);
      clearTimeout(land);
    };
  }, [run]);
  return (
    <section ref={box} className={`story ${quiet ? "" : run ? "play" : "wait"}`} aria-labelledby="story-title">
      <div className="story-say">
        <h2 id="story-title">Say it like you'd say it to a friend</h2>
        <p className="lead">
          English, Hindi or a mix. It checks 120 kitchens in six cities against your diet, your allergies and your budget.
        </p>
        {run > 0 && (
          <button className="btn" onClick={() => setRun(run + 1)}>
            Play it again
          </button>
        )}
      </div>
      <div className="story-chat" key={run}>
        <p className="mine" lang="hi-Latn">
          Kuch spicy chahiye, ₹300 ke andar
        </p>
        <p className="tool-line">
          <Steam /> Checked the kitchens near you
        </p>
        <p>This one's spicy, 12 minutes to cook, and under ₹300. Shall I add it?</p>
        <div className="label" data-dish="story">
          <DishArt name="Mysore Masala Dosa" />
          <div className="label-text">
            <b>Mysore Masala Dosa</b>
            <small>
              <VegMark type="veg" /> Sweet Corner 85
            </small>
            <span className="label-price">
              <b className="num">₹272</b>
              <small>Rated 4.7</small>
            </span>
          </div>
        </div>
        <p className="mine" lang="hi-Latn">
          Haan, add karo
        </p>
      </div>
      <div className="story-tiffin">
        <div data-tiffin>
          <Tiffin filled={filled ? 1 : 0} />
        </div>
        <p className="total">
          <Money value={filled ? 272 : 0} />
        </p>
        <p className="small">Nothing is ordered until you confirm the bill.</p>
      </div>
    </section>
  );
}
