import { EnvError, getEnv } from "@/kernel/env";

/** O Next registra a falha do `register` e continua no ar; aqui o processo precisa parar. */
export function checkEnvironment(): void {
  try {
    getEnv();
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    // catch-sem-log: a mensagem sai direto para quem está subindo o processo.
    console.error(error.message);
    process.exit(1);
  }
}
