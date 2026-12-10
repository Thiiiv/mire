import { describe, expect, it } from "vitest";
import { LookaheadScheduler } from "./scheduler";

/** Horloge et timers factices : on avance le temps à la main. */
function rig(opts: { lookahead?: number; dur?: (i: number) => number } = {}) {
  let clock = 0;
  const timers = new Map<number, () => void>();
  let nextId = 1;
  const calls: { time: number; index: number; late: boolean; at: number }[] = [];
  const s = new LookaheadScheduler({
    now: () => clock, lookahead: opts.lookahead ?? 0.5, intervalMs: 50,
    step: (time, index, late) => { calls.push({ time, index, late, at: clock }); return opts.dur ? opts.dur(index) : 0.25; },
    setTimer: (fn) => { const id = nextId++; timers.set(id, fn); return id; },
    clearTimer: (h) => { timers.delete(h as number); },
  });
  const advance = (dt: number): void => { clock += dt; for (const fn of [...timers.values()]) fn(); };
  return { s, calls, advance, timers, setClock: (t: number) => { clock = t; } };
}

describe("LookaheadScheduler", () => {
  it("planifie à l'avance, jamais au-delà de l'horizon, sans doublon, en ordre croissant", () => {
    const r = rig();
    r.s.start();
    for (let i = 0; i < 100; i++) r.advance(0.05);
    expect(r.calls.length).toBeGreaterThan(15);
    r.calls.forEach((c, i) => {
      expect(c.index).toBe(i);
      expect(c.time).toBeLessThanOrEqual(c.at + 0.5 + 1e-9);
      if (i) expect(c.time).toBeGreaterThan(r.calls[i - 1]!.time);
      expect(c.late).toBe(false);
    });
    expect(r.calls[1]!.time - r.calls[0]!.time).toBeCloseTo(0.25, 9);
  });
  it("durées variables : le temps suit la somme des durées renvoyées", () => {
    const r = rig({ dur: (i) => 0.1 + 0.05 * (i % 3) });
    r.s.start();
    for (let i = 0; i < 40; i++) r.advance(0.05);
    let t = 0;
    r.calls.forEach((c) => { expect(c.time).toBeCloseTo(t, 9); t += 0.1 + 0.05 * (c.index % 3); });
  });
  it("stop : plus aucun pas, timer supprimé ; stop deux fois sans effet", () => {
    const r = rig();
    r.s.start();
    r.advance(0.1);
    const n = r.calls.length;
    r.s.stop(); r.s.stop();
    expect(r.timers.size).toBe(0);
    r.advance(2); r.s.tick();
    expect(r.calls.length).toBe(n);
    expect(r.s.isRunning).toBe(false);
  });
  it("start idempotent : un seul timer", () => {
    const r = rig();
    r.s.start(); r.s.start();
    expect(r.timers.size).toBe(1);
  });
  it("horloge figée (contexte suspendu) : aucune planification supplémentaire, reprise sans rafale", () => {
    const r = rig();
    r.s.start();
    r.advance(0.1);
    const n = r.calls.length;
    for (let i = 0; i < 50; i++) r.advance(0); // suspendu : currentTime ne bouge pas
    expect(r.calls.length).toBe(n);
    r.advance(0.3);
    expect(r.calls.length).toBeGreaterThan(n);
    expect(r.calls.every((c) => !c.late)).toBe(true);
  });
  it("retard (onglet gelé) : les pas dépassés sont signalés late, l'état avance", () => {
    const r = rig();
    r.s.start();
    r.advance(0.05);
    r.setClock(10);
    r.advance(0);
    const late = r.calls.filter((c) => c.late);
    expect(late.length).toBeGreaterThan(30);
    expect(r.calls[r.calls.length - 1]!.time).toBeGreaterThanOrEqual(10);
    expect(r.calls.filter((c) => !c.late && c.time < 9.9).length).toBeLessThan(5);
  });
  it("durée invalide (0, NaN) : pas de boucle infinie", () => {
    const r = rig({ dur: () => NaN });
    r.s.start();
    r.advance(0.1);
    expect(r.calls.length).toBeLessThan(1000);
  });
  it("mode manuel : aucun timer, advanceTo pilote", () => {
    const calls: number[] = [];
    const s = new LookaheadScheduler({ now: () => 0, lookahead: 1, intervalMs: 50, manual: true, step: (t) => { calls.push(t); return 0.5; } });
    s.start(0);
    expect(calls).toEqual([0, 0.5]);
    s.advanceTo(3);
    expect(calls.length).toBe(8);
  });
});
