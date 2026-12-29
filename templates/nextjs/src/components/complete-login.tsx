"use client";

import { completeServerLogin } from "@adaflow/sdk";
import { useEffect, useState } from "react";
import { postJson } from "./api-client";
import { CenteredPage } from "./centered-page";
import { LoginLink } from "./login-link";

const FAILURES = {
  no_code: "O Adaflow não devolveu a confirmação do login.",
  rejected: "O login venceu ou começou em outra janela.",
  unavailable: "O Adaflow não respondeu agora. Tente de novo em instantes.",
} as const;

const NO_ACCESS = new Set(["ORGANIZATION_REQUIRED", "ORGANIZATION_NOT_ENABLED", "ACCESS_REVOKED"]);

type Outcome = { goTo: string } | { failure: string };

async function finishLogin(): Promise<Outcome> {
  const login = await completeServerLogin({ authUrl: "/api/adaflow-auth" });
  if (!login.ok) return { failure: FAILURES[login.reason] };
  const entry = await postJson("/api/session");
  if (entry.ok) return { goTo: login.returnTo };
  if (NO_ACCESS.has(entry.error.code)) return { goTo: `/sem-acesso?motivo=${entry.error.code}` };
  return { failure: entry.error.message };
}

/** Troca o código do login pela sessão no servidor. Nenhum token passa por aqui. */
export function CompleteLogin() {
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    void finishLogin().then((outcome) => {
      if ("goTo" in outcome) window.location.replace(outcome.goTo);
      else setFailure(outcome.failure);
    });
  }, []);

  if (!failure) return <CenteredPage title="Entrando" text="Confirmando seu acesso com o Adaflow." />;
  return (
    <CenteredPage title="Não foi possível entrar" text={failure}>
      <LoginLink label="Tentar de novo" />
    </CenteredPage>
  );
}
