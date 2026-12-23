"use client";

import { Button as AstryxButton, type ButtonProps } from "@astryxdesign/core/Button";

/** O maior botão do Astryx tem 36 px. A classe garante o alvo de toque de 44 px. */
export function Button({ className, ...props }: ButtonProps) {
  return <AstryxButton size="lg" {...props} className={["touch-target", className].filter(Boolean).join(" ")} />;
}
