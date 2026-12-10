/** Famille d'erreur : l'UI s'en sert pour adapter le message et savoir si « Réessayer » a un sens. */
export type ApiErrorKind = "network" | "timeout" | "server" | "invalid" | "notfound" | "ratelimit" | "badrequest";

/** Erreur dont le `message` est destiné au joueur : toujours en français, jamais de détail technique. */
export class ApiClientError extends Error {
  constructor(message: string, readonly kind: ApiErrorKind, readonly status?: number) {
    super(message);
    this.name = "ApiClientError";
  }
}

