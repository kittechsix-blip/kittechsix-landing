/** Schematic teaching kinematics, not measured physiology or a diagnostic classifier. */
export type Side = "right" | "left";
export type Gaze = Side | "center";
export type ImpulseSide = "affected" | "unaffected";

export const opposite = (side: Side): Side =>
  side === "right" ? "left" : "right";
export const screenSign = (side: Side) => (side === "right" ? -1 : 1);
const clamp = (value: number) => Math.max(0, Math.min(1, value));
export function nystagmusModel(fast: Side, gaze: Gaze, elapsed: number) {
  const intensity = gaze === "center" ? 0.65 : gaze === fast ? 1 : 0.24;
  const period = 1500;
  const phase = (((elapsed % period) + period) % period) / period;
  const amplitude = 8 * intensity;
  const baseline = gaze === "center" ? 0 : screenSign(gaze) * 8;
  const fastSign = screenSign(fast);
  const slow = phase < 0.88;
  const wave = slow ? 1 - (2 * phase) / 0.88 : -1 + (2 * (phase - 0.88)) / 0.12;
  return {
    x: baseline + fastSign * amplitude * wave,
    phase: slow ? "slow" : "fast",
    intensity,
    amplitude,
    baseline,
    fastSign,
  };
}
export function impulseModel(fast: Side, test: ImpulseSide, elapsed: number) {
  const affected = opposite(fast);
  const headSide = test === "affected" ? affected : fast;
  const turn = clamp((elapsed - 650) / 450);
  const correction = test === "affected" ? clamp((elapsed - 1850) / 280) : 1;
  const angle = (-screenSign(headSide) * 24 * turn * Math.PI) / 180;
  const target = { x: 180, y: 294 };
  const rotate = (x: number, y: number, a: number) => ({
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a),
  });
  const eyes = [-23, 23].map((x) => {
    const p = rotate(x, 32, angle);
    const origin = { x: 180 + p.x, y: 155 + p.y };
    const exact = Math.atan2(target.y - origin.y, target.x - origin.x);
    // Partial VOR compensation: 65% of head rotation remains as gaze error.
    const error = test === "affected" ? angle * 0.65 * (1 - correction) : 0;
    const direction = exact + error;
    const length = Math.hypot(target.x - origin.x, target.y - origin.y);
    const end = {
      x: origin.x + Math.cos(direction) * length,
      y: origin.y + Math.sin(direction) * length,
    };
    const local = direction - angle;
    return {
      origin,
      end,
      pupil: { x: x + Math.cos(local) * 8, y: 32 + Math.sin(local) * 8 },
      error,
    };
  });
  const stage = elapsed < 650 ? 0 : elapsed < 1850 ? 1 : 2;
  return {
    affected,
    headSide,
    angle: (angle * 180) / Math.PI,
    target,
    eyes,
    stage,
    turn,
    correction,
    offTarget: eyes.some((e) => Math.abs(e.error) > 0.015),
  };
}
export function guideModel(elapsed: number) {
  const lesson = Math.min(2, Math.floor(elapsed / 4200));
  const local = elapsed - lesson * 4200;
  return {
    lesson,
    elapsed: Math.min(local, lesson === 2 ? 2800 : 3000),
    done: elapsed >= 12600,
  };
}
