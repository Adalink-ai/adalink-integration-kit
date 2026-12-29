"use client";

import { CenteredPage } from "@/components/centered-page";
import { Button, Text } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <CenteredPage title="Algo falhou do nosso lado" text="Tente de novo. Se continuar, avise o suporte.">
      {error.digest && <Text type="supporting">Código para o suporte: {error.digest}</Text>}
      <Button label="Tentar de novo" variant="primary" onClick={reset} />
    </CenteredPage>
  );
}
