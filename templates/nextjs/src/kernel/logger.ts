import pino, { type DestinationStream, type Logger } from "pino";

const SENSITIVE = ["authorization", "cookie", "token", "jwt", "secret", "password", "email", "name", "text"];

export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      // Rede de segurança: a regra é não passar esses campos ao log.
      redact: { paths: SENSITIVE.flatMap((key) => [key, `*.${key}`]), censor: "[removido]" },
    },
    destination,
  );
}

let shared: Logger | undefined;

export function logger(): Logger {
  // Lê direto do ambiente: o log precisa funcionar mesmo quando a validação do ambiente falha.
  shared ??= createLogger(process.env.LOG_LEVEL || "info");
  return shared;
}
