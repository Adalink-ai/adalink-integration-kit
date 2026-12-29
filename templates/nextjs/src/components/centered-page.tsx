import type { ReactNode } from "react";
import { Heading, Text } from "./ui";

export function CenteredPage({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <main id="conteudo" className="centered-page">
      <Heading level={1}>{title}</Heading>
      <Text as="p" color="secondary">
        {text}
      </Text>
      {children}
    </main>
  );
}
