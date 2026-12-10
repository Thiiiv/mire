/** AudioContext partagé et créé paresseusement : les navigateurs exigent un geste utilisateur avant de le démarrer. */
let ctx: AudioContext | null = null;

export function getAudio(): AudioContext {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
