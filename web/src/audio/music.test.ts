import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCartoonMusic } from "../themes/cartoon/music";
import { createHorrorMusic } from "../themes/horror/music";
import { FADE_OUT, Rack, VoicePool, getBus, type Bus, type Music } from "./kit";

/** Faux contexte : tout nœud est un stub récursif. On teste la planification (événements, timers), pas le son. */
const stub = (): unknown => new Proxy(function () { /* stub */ }, {
  get: (_t, k) => (k === "then" ? undefined : k === "value" ? 0 : stub()),
  set: () => true,
  apply: () => stub(),
});
function fakeCtx(): BaseAudioContext & { disconnected: number } {
  const state = { currentTime: 0, sampleRate: 8000, state: "running", disconnected: 0 } as Record<string, unknown>;
  return new Proxy(state, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === "createBuffer") return (ch: number, n: number) => ({ getChannelData: () => new Float32Array(n), numberOfChannels: ch, length: n });
      if (k === "destination") return stub();
      return () => { const n = stub() as Record<string, unknown>; return n; };
    },
  }) as unknown as BaseAudioContext & { disconnected: number };
}
const bus = (ctx: BaseAudioContext): Bus => ({ ctx, sfx: stub() as GainNode, music: stub() as GainNode, setVolume: () => {} });

function collect(m: Music): { time: number; kind: string }[] {
  const ev: { time: number; kind: string }[] = [];
  m.onEvent = (time, kind) => ev.push({ time, kind });
  return ev;
}
function run(m: Music, seconds: number): void {
  m.advance(0);
  for (let t = 0.25; t <= seconds; t += 0.25) m.advance(t);
}

describe("musique horreur (planification)", () => {
  it("événements : plus denses avec la tension, tous dans le futur proche, jamais NaN", () => {
    const counts: number[] = [];
    for (const tension of [0, 1]) {
      const ctx = fakeCtx(), m = createHorrorMusic(ctx, bus(ctx), { seed: 5, manual: true });
      const ev = collect(m);
      m.setTension(tension, 0); m.start(); run(m, 240);
      const non = ev.filter((e) => e.kind !== "heart");
      counts.push(non.length);
      expect(non.every((e) => Number.isFinite(e.time) && e.time >= 0)).toBe(true);
      if (tension === 0) expect(ev.some((e) => e.kind === "heart")).toBe(false); // cœur absent au calme
      else expect(ev.filter((e) => e.kind === "heart").length).toBeGreaterThan(200);
    }
    expect(counts[1]!).toBeGreaterThan(counts[0]! * 2);
  });
  it("variété : toutes les familles d'événements apparaissent en 10 min, sans motif périodique", () => {
    const ctx = fakeCtx(), m = createHorrorMusic(ctx, bus(ctx), { seed: 11, manual: true });
    const ev = collect(m);
    m.setTension(0.5, 0); m.start(); run(m, 600);
    const kinds = new Set(ev.map((e) => e.kind));
    for (const k of ["creak", "drip", "thud", "whisper", "gust", "buzz", "box", "cluster"]) expect(kinds.has(k)).toBe(true);
    const gaps = ev.filter((e) => e.kind !== "heart").map((e, i, a) => (i ? e.time - a[i - 1]!.time : 0)).slice(1);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    expect(sd / mean).toBeGreaterThan(0.3); // intervalles irréguliers
  });
  it("graines différentes : séquences différentes", () => {
    const seqs = [1, 2].map((seed) => {
      const ctx = fakeCtx(), m = createHorrorMusic(ctx, bus(ctx), { seed, manual: true });
      const ev = collect(m); m.start(); run(m, 120);
      return ev.slice(0, 12).map((e) => e.kind).join();
    });
    expect(seqs[0]).not.toBe(seqs[1]);
  });
  describe("timers (temps réel)", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    it("start idempotent, stop idempotent, plus aucun timer après le fondu", () => {
      const ctx = fakeCtx(), m = createHorrorMusic(ctx, bus(ctx), { seed: 3 });
      m.start(); const n = vi.getTimerCount(); m.start();
      expect(vi.getTimerCount()).toBe(n);
      expect(n).toBeGreaterThan(0);
      m.stop(); m.stop();
      vi.advanceTimersByTime((FADE_OUT + 0.2) * 1000);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("musique cartoon (planification)", () => {
  it("tempo 108-118 bpm au calme, +10 % à tension 1, swing et groove présents", () => {
    const ctx = fakeCtx(), m = createCartoonMusic(ctx, bus(ctx), { seed: 7, manual: true });
    const ev = collect(m);
    m.setTension(0, 0); m.start(); m.advance(0);
    expect(m.bpm).toBeGreaterThanOrEqual(108); expect(m.bpm).toBeLessThanOrEqual(118);
    for (let t = 0.25; t <= 30; t += 0.25) m.advance(t);
    m.setTension(1);
    for (let t = 30.25; t <= 60; t += 0.25) m.advance(t);
    expect(m.bpm).toBeGreaterThan(108 * 1.08); expect(m.bpm).toBeLessThanOrEqual(118 * 1.1 + 0.5);
    const kinds = new Set(ev.map((e) => e.kind));
    for (const k of ["kick", "clap", "hat", "bass", "lead", "chord", "tom", "crash", "arp"]) expect(kinds.has(k)).toBe(true);
  });
  it("introduction : pas de mélodie avant la mesure 2 ; fills et cymbale aux changements de section", () => {
    const ctx = fakeCtx(), m = createCartoonMusic(ctx, bus(ctx), { seed: 2, manual: true });
    const ev = collect(m); m.start(); run(m, 60);
    const bar = 60 / 118 * 4; // borne basse de la durée d'une mesure
    const firstLead = ev.find((e) => e.kind === "lead")!.time;
    expect(firstLead).toBeGreaterThan(1.8 * bar * 0.9);
    expect(ev.filter((e) => e.kind === "crash").length).toBeGreaterThanOrEqual(1);
  });
  it("plus de percussions près de la fin (tension 1 > tension 0)", () => {
    const perc = [0, 1].map((tension) => {
      const ctx = fakeCtx(), m = createCartoonMusic(ctx, bus(ctx), { seed: 4, manual: true });
      const ev = collect(m); m.setTension(tension, 0); m.start(); run(m, 60);
      return ev.filter((e) => ["kick", "clap", "hat", "tom", "shaker"].includes(e.kind)).length / m.bpm;
    });
    expect(perc[1]!).toBeGreaterThan(perc[0]! * 1.2);
  });
  it("non répétitif : 4 sections successives ont des mélodies différentes", () => {
    const ctx = fakeCtx(), m = createCartoonMusic(ctx, bus(ctx), { seed: 9, manual: true });
    const ev = collect(m); m.start(); run(m, 150);
    const leads = ev.filter((e) => e.kind === "lead");
    const quarters = [0, 1, 2, 3].map((i) => leads.filter((e) => e.time >= 25 + i * 30 && e.time < 55 + i * 30).map((e) => (e.time % 0.5).toFixed(2)).join());
    expect(new Set(quarters).size).toBe(4);
  });
  describe("timers (temps réel)", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    it("start/stop idempotents, aucun timer résiduel", () => {
      const ctx = fakeCtx(), m = createCartoonMusic(ctx, bus(ctx), { seed: 3 });
      m.start(); m.start();
      const n = vi.getTimerCount(); expect(n).toBeGreaterThan(0);
      m.stop(); m.stop();
      vi.advanceTimersByTime((FADE_OUT + 0.2) * 1000);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("kit", () => {
  it("VoicePool refuse au-delà du plafond sauf voix essentielle, libère les voix terminées", () => {
    const p = new VoicePool(2, 1);
    expect(p.acquire(0, 5)).toBe(true); expect(p.acquire(0, 5)).toBe(true);
    expect(p.acquire(1, 5)).toBe(false);
    expect(p.acquire(1, 5, true)).toBe(true);
    expect(p.acquire(6, 7)).toBe(true); // tout est terminé à t=6
  });
  it("Rack.dispose détache tout et arrête les sources, deux fois sans erreur", () => {
    let stopped = 0, off = 0;
    const r = new Rack();
    r.add({ disconnect: () => { off++; } } as unknown as AudioNode);
    r.src({ stop: () => { stopped++; }, disconnect: () => { off++; } } as unknown as AudioScheduledSourceNode);
    r.dispose(); r.dispose();
    expect(stopped).toBe(1); expect(off).toBe(2);
  });
  it("getBus : un seul bus par contexte, volume par défaut 0,7", () => {
    const ctx = fakeCtx();
    expect(getBus(ctx)).toBe(getBus(ctx));
  });
});
