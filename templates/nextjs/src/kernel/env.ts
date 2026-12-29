import { z } from "zod";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const SECRET_MIN_LENGTH = 32;

const url = z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/$/, ""));
const secret = z.string().min(SECRET_MIN_LENGTH, `precisa de ${SECRET_MIN_LENGTH} caracteres ou mais`);
const hostList = z.string().transform((value) =>
  value
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);

const schema = z
  .object({
    APP_URL: url,
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    DATA_ENCRYPTION_KEY: secret,
    ADAFLOW_URL: url,
    ADAFLOW_GATEWAY_URL: url,
    ADAFLOW_JWKS_URL: url.optional(),
    ADAFLOW_JWT_ISSUER: z.string().min(1),
    ADAFLOW_APP_SLUG: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use minúsculas, números e hífen"),
    ADAFLOW_SSO_REDIRECT_HOSTS: hostList,
    ADAFLOW_SESSION_SECRET: secret,
    CRON_SECRET: secret.optional(),
  })
  .superRefine((env, context) => {
    const app = new URL(env.APP_URL);
    if (app.protocol !== "https:" && !LOCAL_HOSTS.has(app.hostname)) {
      context.addIssue({ code: "custom", path: ["APP_URL"], message: "precisa ser https fora de localhost" });
    }
    if (!env.ADAFLOW_SSO_REDIRECT_HOSTS.includes(app.hostname)) {
      context.addIssue({
        code: "custom",
        path: ["ADAFLOW_SSO_REDIRECT_HOSTS"],
        message: "precisa conter o host de APP_URL",
      });
    }
    if (env.DATA_ENCRYPTION_KEY === env.ADAFLOW_SESSION_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["DATA_ENCRYPTION_KEY"],
        message: "precisa ser diferente de ADAFLOW_SESSION_SECRET",
      });
    }
  })
  .transform((env) => ({
    ...env,
    APP_ORIGIN: new URL(env.APP_URL).origin,
    ADAFLOW_JWKS_URL: env.ADAFLOW_JWKS_URL ?? `${env.ADAFLOW_GATEWAY_URL}/v1/auth/jwks`,
  }));

export type Env = z.infer<typeof schema>;

/** Lista variável e motivo, nunca o valor: a mensagem vai para o log da subida. */
export class EnvError extends Error {
  constructor(issues: readonly z.core.$ZodIssue[]) {
    super(`Ambiente inválido:\n${issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`).join("\n")}`);
    this.name = "EnvError";
  }
}

export function readEnv(source: Record<string, string | undefined>): Env {
  // Linha `VAR=` no .env chega como texto vazio e significa "não informada".
  const informed = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = schema.safeParse(informed);
  if (!result.success) throw new EnvError(result.error.issues);
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= readEnv(process.env);
  return cached;
}
