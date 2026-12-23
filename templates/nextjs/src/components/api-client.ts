import { z } from "zod";

const errorBody = z.object({ code: z.string(), message: z.string(), supportId: z.string() });

export interface ApiFailure {
  code: string;
  message: string;
  supportId?: string;
}

export type ApiResult = { ok: true } | { ok: false; error: ApiFailure };

/** Única saída da tela para a API do app. Nunca lança: a tela decide pelo `code`. */
export async function postJson(path: `/api/${string}`, body: unknown = {}): Promise<ApiResult> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    const parsed = errorBody.safeParse(await response.json());
    if (parsed.success) return { ok: false, error: parsed.data };
  } catch {
    // catch-sem-log: roda no navegador; sem rede ou com resposta ilegível, a pessoa vê a mensagem abaixo.
  }
  return { ok: false, error: { code: "NETWORK", message: "Não foi possível falar com o app. Confira a conexão." } };
}
