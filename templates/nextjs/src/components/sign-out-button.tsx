"use client";

import { useState } from "react";
import { postJson } from "./api-client";
import { Button } from "./ui";

export function SignOutButton() {
  const [failed, setFailed] = useState(false);

  async function signOut(): Promise<void> {
    const result = await postJson("/api/adaflow-auth/v1/auth/sign-out");
    if (result.ok) window.location.replace("/entrar");
    else setFailed(true);
  }

  return <Button label={failed ? "Sair: tentar de novo" : "Sair"} variant="ghost" clickAction={signOut} />;
}
