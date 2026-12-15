import {
  opposite,
  nystagmusModel,
  impulseModel,
  guideModel,
  type Side,
  type Gaze,
  type ImpulseSide,
} from "./lateralization-model.js";

interface VisualState {
  fast: Side;
  gaze: Gaze;
  mode: "nystagmus" | "hit";
  test: ImpulseSide;
  elapsed: number;
  playing: boolean;
  slower: boolean;
  uncertain: boolean;
  lesson: number;
  guide: boolean;
  guideElapsed: number;
  guideDone: boolean;
}

/** Owns the isolated illustration DOM. React mounts it; cleanup releases every resource. */
export function mountLateralization(root: HTMLDivElement, prefix: string) {
  const abort = new AbortController();
  let disposed = false;
  const listen = (target: EventTarget, type: string, handler: EventListener) =>
    target.addEventListener(type, handler, { signal: abort.signal });

  const q = (id: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(
      "#" + CSS.escape(prefix + id)
    );
    if (!element) throw new Error("Missing lateralization element: " + id);
    return element;
  };
  const buttons = (attribute: string) => [
    ...root.querySelectorAll<HTMLButtonElement>("button[" + attribute + "]"),
  ];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const state: VisualState = {
    fast: "right",
    gaze: "center",
    mode: "nystagmus",
    test: "affected",
    elapsed: 0,
    playing: !reduced.matches,
    slower: false,
    uncertain: false,
    lesson: 0,
    guide: false,
    guideElapsed: 0,
    guideDone: false,
  };
  let raf: number | null = null,
    previous: number | null = null,
    visible = true,
    lastPhase = "",
    lastStage = -1;
  const set = (
    element: Element,
    attributes: Record<string, string | number | boolean>
  ) =>
    Object.entries(attributes).forEach(([key, value]) =>
      element.setAttribute(key, String(value))
    );
  function describe() {
    const affected = opposite(state.fast);
    const sideText = state.fast.toUpperCase();
    q("vk-hit-rule-ear").textContent = affected.toUpperCase() + " EAR";
    q("vk-example").hidden = state.uncertain;
    q("vk-uncertain").hidden = !state.uncertain;
    q("vk-unsure").setAttribute("aria-pressed", String(state.uncertain));
    buttons("data-fast").forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(!state.uncertain && b.dataset.fast === state.fast)
      )
    );
    buttons("data-lesson").forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(Number(b.dataset.lesson) === state.lesson)
      )
    );
    q("vk-show").textContent = state.guide
      ? "Stop guide"
      : state.guideDone
      ? "Show again"
      : "Show me";
    const lessons = [
      "1 of 3 · Fast phase toward the " + state.fast.toUpperCase() + " ear.",
      "2 of 3 · Look " +
        state.fast.toUpperCase() +
        ": nystagmus gets stronger.",
      "3 of 3 · HIT toward the " + affected.toUpperCase() + " affected ear.",
    ];
    q("vk-guide-label").textContent =
      state.guide || state.guideDone
        ? lessons[state.lesson] + (state.guideDone ? " Complete." : "")
        : "Three steps. Follow the eyes.";
    buttons("data-gaze").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.gaze === state.gaze))
    );
    buttons("data-hit").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.hit === state.test))
    );
    q("vk-result").textContent = affected.toUpperCase() + " EAR AFFECTED";
    q("vk-result-detail").textContent =
      "Opposite the " + state.fast + "-beating fast phase.";
    q("vk-nystagmus").hidden = state.mode !== "nystagmus";
    q("vk-hit").hidden = state.mode !== "hit";
    q("vk-strength-r").textContent =
      state.fast === "right" ? "Nystagmus stronger" : "Nystagmus weaker";
    q("vk-strength-l").textContent =
      state.fast === "left" ? "Nystagmus stronger" : "Nystagmus weaker";
    const strength =
      state.gaze === "center"
        ? "Straight ahead"
        : state.gaze === state.fast
        ? "Stronger on " + state.gaze + " gaze"
        : "Weaker on " + state.gaze + " gaze";
    q("vk-gaze-summary").textContent =
      strength + " · still " + state.fast + "-beating.";
    set(q("vk-fast-arrow"), {
      d: state.fast === "right" ? "M209 81L151 81" : "M151 81L209 81",
    });
    ["r", "l"].forEach((short, i) => {
      const weak = affected === (i === 0 ? "right" : "left");
      set(q("vk-ear-" + short), {
        fill: weak ? "url(#" + prefix + "vk-hatch)" : "none",
        "stroke-width": weak ? 3 : 1.5,
      });
      set(q("vk-hit-ear-" + short), {
        fill: weak ? "url(#" + prefix + "vk-hit-hatch)" : "var(--vk-paper)",
        "stroke-width": weak ? 3 : 1.5,
      });
      // SVG does not consistently honor the HTML hidden attribute.
      q("vk-weak-" + short).style.display = weak ? "" : "none";
      q("vk-weak-" + short).removeAttribute("hidden");
    });
    q("vk-hit-affected").textContent =
      "Test " + affected.toUpperCase() + " · affected";
    q("vk-hit-normal").textContent = "Test " + sideText + " · compare";
    const headSide = state.test === "affected" ? affected : state.fast;
    q("vk-head-label").textContent =
      headSide === "left" ? "HEAD turns LEFT →" : "← HEAD turns RIGHT";
    set(q("vk-head-arrow"), {
      d:
        headSide === "left" ? "M150 70Q180 58 210 70" : "M210 70Q180 58 150 70",
    });
    set(q("vk-lost-target"), {
      x: headSide === "left" ? 348 : 12,
      "text-anchor": headSide === "left" ? "end" : "start",
    });
    q("vk-corrective-label").textContent = "EYES " + sideText;
    set(q("vk-corrective-label"), {
      x: state.fast === "right" ? 12 : 348,
      "text-anchor": state.fast === "right" ? "start" : "end",
    });
    set(q("vk-corrective-path"), {
      d: state.fast === "right" ? "M86 257L25 257" : "M274 257L335 257",
    });
    q("vk-hit-summary").textContent =
      state.test === "affected"
        ? "Head " +
          affected.toUpperCase() +
          ". Corrective eyes " +
          sideText +
          ", back to target."
        : "Head " + sideText + ". Eyes compensate; fixation stays on target.";
    buttons("data-step")[2].textContent =
      state.test === "affected" ? "3. Catch up" : "3. Still fixed";
    q("vk-eye-title").textContent =
      state.fast +
      "-beating nystagmus; " +
      affected.toUpperCase() +
      " EAR AFFECTED";
    q("vk-eye-desc").textContent =
      "Facing the patient: patient right is screen left. Both eyes drift slowly " +
      affected +
      " then reset quickly " +
      state.fast +
      ". Gaze " +
      state.fast +
      " increases intensity; opposite gaze weakens it without reversal.";
    q("vk-hit-title").textContent =
      "Head impulse toward patient " +
      headSide +
      "; " +
      (state.test === "affected" ? "abnormal example" : "normal comparison");
    q("vk-hit-desc").textContent =
      "Overhead view. Examiner below; patient right is screen left. Head turns " +
      headSide +
      ". " +
      q("vk-hit-summary").textContent;
    q("vk-motion-note").textContent =
      (reduced.matches
        ? "Reduced motion · use Play or Step"
        : "Slowed teaching motion") +
      " · " +
      (state.mode === "nystagmus"
        ? "horizontal component simplified"
        : "VOR mechanism isolated");
    lastPhase = "";
    lastStage = -1;
    draw();
    syncPlayback();
  }
  function draw() {
    if (state.mode === "nystagmus") {
      const frame = nystagmusModel(state.fast, state.gaze, state.elapsed);
      ["r", "l"].forEach((side) =>
        set(q("vk-iris-" + side), {
          transform: "translate(" + frame.x.toFixed(3) + " 0)",
        })
      );
      set(q("vk-eye-svg"), {
        "data-fast": state.fast,
        "data-gaze": state.gaze,
        "data-eye-x": frame.x.toFixed(3),
        "data-intensity": frame.intensity,
      });
      if (frame.phase !== lastPhase) {
        q("vk-phase").dataset.phase = frame.phase;
        q("vk-phase-text").textContent =
          frame.phase === "slow"
            ? "Slow drift " +
              (opposite(state.fast) === "left" ? "→" : "←") +
              " patient’s " +
              opposite(state.fast)
            : "FAST reset " +
              (state.fast === "right" ? "←" : "→") +
              " patient’s " +
              state.fast;
        lastPhase = frame.phase;
      }
    } else {
      const frame = impulseModel(state.fast, state.test, state.elapsed);
      set(q("vk-head"), {
        transform: "translate(180 155) rotate(" + frame.angle.toFixed(3) + ")",
      });
      frame.eyes.forEach((eye, i) => {
        const short = i === 0 ? "r" : "l";
        set(q("vk-ray-" + short), {
          d:
            "M" +
            eye.origin.x.toFixed(3) +
            " " +
            eye.origin.y.toFixed(3) +
            "L" +
            eye.end.x.toFixed(3) +
            " " +
            eye.end.y.toFixed(3),
          "stroke-dasharray": frame.offTarget ? "4 4" : "none",
        });
        set(q("vk-hit-pupil-" + short), {
          cx: eye.pupil.x.toFixed(3),
          cy: eye.pupil.y.toFixed(3),
        });
      });
      q("vk-target-ring").style.opacity = frame.offTarget ? "0.2" : "1";
      q("vk-lost-target").style.display = frame.offTarget ? "" : "none";
      q("vk-corrective-arrow").style.display =
        frame.stage === 2 && state.test === "affected" ? "" : "none";
      set(q("vk-hit-svg"), {
        "data-head-side": frame.headSide,
        "data-stage": frame.stage,
        "data-off-target": frame.offTarget,
        "data-angle": frame.angle.toFixed(3),
      });
      if (frame.stage !== lastStage) {
        const captions =
          state.test === "affected"
            ? [
                "1 · Eyes fix on the target",
                "2 · Head " + frame.headSide.toUpperCase() + " — gaze slips",
                "3 · Eyes " + state.fast.toUpperCase() + " — catch-up saccade",
              ]
            : [
                "1 · Eyes fix on the target",
                "2 · Head " +
                  frame.headSide.toUpperCase() +
                  " — eyes compensate",
                "3 · Fixation maintained — no catch-up",
              ];
        q("vk-hit-caption").textContent = captions[frame.stage];
        buttons("data-step").forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(Number(b.dataset.step) === frame.stage)
          )
        );
        lastStage = frame.stage;
      }
    }
  }
  function syncPlayback() {
    q("vk-play").textContent = state.playing
      ? "Pause"
      : state.mode === "hit" && state.elapsed >= 2800
      ? "Replay"
      : "Play";
    q("vk-play").setAttribute(
      "aria-label",
      state.playing ? "Pause animation" : "Play animation"
    );
    if (state.playing && visible && !document.hidden && !state.uncertain) {
      if (raf === null) {
        previous = null;
        raf = requestAnimationFrame(tick);
      }
    } else if (raf !== null) {
      cancelAnimationFrame(raf);
      raf = null;
      previous = null;
    }
  }
  function tick(time: number) {
    raf = null;
    if (disposed) return;
    if (!state.playing || !visible || document.hidden || state.uncertain)
      return;
    const delta =
      previous === null
        ? 0
        : Math.min(time - previous, 70) * (state.slower ? 0.45 : 1);
    previous = time;
    if (state.guide) {
      state.guideElapsed += delta;
      const guided = guideModel(state.guideElapsed);
      const changed = guided.lesson !== state.lesson;
      if (changed) configureLesson(guided.lesson);
      state.elapsed = guided.elapsed;
      if (guided.done) {
        state.guide = false;
        state.guideDone = true;
        state.playing = false;
      }
      if (changed || guided.done) {
        describe();
        return;
      }
    } else {
      state.elapsed += delta;
      if (state.mode === "hit" && state.elapsed >= 2800) {
        state.elapsed = 2800;
        state.playing = false;
      }
    }
    draw();
    if (state.playing) raf = requestAnimationFrame(tick);
    else syncPlayback();
  }
  function resetMotion() {
    state.elapsed = 0;
    previous = null;
  }
  function cancelGuide() {
    state.guide = false;
    state.guideDone = false;
    state.guideElapsed = 0;
  }
  function configureLesson(lesson: number) {
    state.lesson = lesson;
    state.mode = lesson === 2 ? "hit" : "nystagmus";
    state.gaze = lesson === 1 ? state.fast : "center";
    state.test = "affected";
    resetMotion();
  }
  listen(q("vk-show"), "click", () => {
    if (state.guide) {
      cancelGuide();
      state.playing = false;
    } else {
      cancelGuide();
      configureLesson(0);
      state.guide = true;
      state.playing = !reduced.matches;
    }
    describe();
  });
  buttons("data-fast").forEach((b) =>
    listen(b, "click", () => {
      cancelGuide();
      state.fast = b.dataset.fast as Side;
      state.uncertain = false;
      configureLesson(state.lesson);
      describe();
    })
  );
  buttons("data-lesson").forEach((b) =>
    listen(b, "click", () => {
      cancelGuide();
      configureLesson(Number(b.dataset.lesson));
      state.playing = false;
      describe();
    })
  );
  buttons("data-gaze").forEach((b) =>
    listen(b, "click", () => {
      cancelGuide();
      state.gaze = b.dataset.gaze as Gaze;
      state.lesson = state.gaze === "center" ? 0 : 1;
      resetMotion();
      describe();
    })
  );
  buttons("data-hit").forEach((b) =>
    listen(b, "click", () => {
      cancelGuide();
      state.test = b.dataset.hit as ImpulseSide;
      resetMotion();
      state.playing = false;
      describe();
    })
  );
  const stepTimes = [0, 1400, 2400];
  buttons("data-step").forEach((b) =>
    listen(b, "click", () => {
      cancelGuide();
      state.elapsed = stepTimes[Number(b.dataset.step)];
      state.playing = false;
      describe();
    })
  );
  listen(q("vk-play"), "click", () => {
    if (state.mode === "hit" && state.elapsed >= 2800) resetMotion();
    state.playing = !state.playing;
    syncPlayback();
  });
  listen(q("vk-step"), "click", () => {
    state.playing = false;
    if (state.guide) {
      const next = Math.min(state.lesson + 1, 2);
      configureLesson(next);
      state.guideElapsed = next * 4200;
      if (next === 2) {
        state.elapsed = 2400;
        state.guide = false;
        state.guideDone = true;
      }
      describe();
      return;
    }
    if (state.mode === "hit") {
      const stage = impulseModel(state.fast, state.test, state.elapsed).stage;
      state.elapsed = stepTimes[(stage + 1) % 3];
    } else {
      const period = 1500,
        frame = state.elapsed % period;
      state.elapsed +=
        frame < 1000
          ? 1000 - frame
          : frame < 1320
          ? 1320 - frame
          : period - frame;
    }
    draw();
    syncPlayback();
  });
  listen(q("vk-slower"), "change", (event) => {
    state.slower = (event.target as HTMLInputElement).checked;
  });
  listen(q("vk-unsure"), "click", () => {
    cancelGuide();
    state.uncertain = true;
    state.playing = false;
    describe();
  });
  listen(document, "visibilitychange", syncPlayback);
  listen(reduced, "change", () => {
    if (reduced.matches) state.playing = false;
    describe();
  });
  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries[0].isIntersecting;
      syncPlayback();
    },
    { threshold: 0.05 }
  );
  observer.observe(root);
  // Keep small SVG labels at least 11 screen pixels on narrow phones.
  const diagramResize = new ResizeObserver((entries) =>
    entries.forEach((entry) => {
      if (entry.contentRect.width < 1) return;
      entry.target.querySelectorAll<SVGTextElement>("text").forEach((text) => {
        const base = Number(text.getAttribute("font-size")) || 12;
        text.style.fontSize =
          Math.max(base, (11 * 360) / entry.contentRect.width) + "px";
      });
    })
  );
  [q("vk-eye-svg"), q("vk-hit-svg")].forEach((svg) =>
    diagramResize.observe(svg)
  );
  describe();

  return () => {
    disposed = true;
    if (raf !== null) cancelAnimationFrame(raf);
    abort.abort();
    observer.disconnect();
    diagramResize.disconnect();
  };
}
