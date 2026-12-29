#!/usr/bin/env bash
# DEPRECATED: prefira a CLI oficial — npx @adaflow/cli skills add
# (gerencia manifest, atualiza com "skills update" e preserva customizações).
#
# Instala as skills do Adalink Integration Kit no repositório de destino.
# Uso:
#   ./scripts/install-skills.sh [caminho-do-projeto]   # com o kit clonado
#   curl -fsSL https://raw.githubusercontent.com/Adalink-ai/adalink-integration-kit/main/scripts/install-skills.sh | bash
set -euo pipefail

echo "AVISO: este script está deprecated — prefira: npx @adaflow/cli skills add"
echo ""

TARGET="${1:-$(pwd)}"
DEST="$TARGET/.claude/skills"
SKILLS=(adaflow-sso adaflow-app-access adaflow-assistants adaflow-autonomous-agent adaflow-generic-chat adaflow-knowledge-repository adaflow-governance adaflow-base44 adaflow-v0 adaflow-auditoria-padrao)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" 2>/dev/null && pwd || true)"
LOCAL_SKILLS_DIR="$SCRIPT_DIR/../skills"

mkdir -p "$DEST"

if [ -d "$LOCAL_SKILLS_DIR/adaflow-sso" ]; then
  # Execução a partir do kit clonado
  for skill in "${SKILLS[@]}"; do
    mkdir -p "$DEST/$skill"
    cp -R "$LOCAL_SKILLS_DIR/$skill/." "$DEST/$skill/"
    echo "✓ $skill"
  done
else
  # Execução via curl | bash — baixa direto do GitHub
  BASE="https://raw.githubusercontent.com/Adalink-ai/adalink-integration-kit/main/skills"
  for skill in "${SKILLS[@]}"; do
    mkdir -p "$DEST/$skill"
    curl -fsSL "$BASE/$skill/SKILL.md" -o "$DEST/$skill/SKILL.md"
    # A auditoria lê o catálogo e o modelo do PRD que ficam ao lado do SKILL.md.
    if [ "$skill" = "adaflow-auditoria-padrao" ]; then
      for extra in padroes.md modelo-prd.md; do
        curl -fsSL "$BASE/$skill/$extra" -o "$DEST/$skill/$extra"
      done
    fi
    echo "✓ $skill"
  done
fi

echo ""
echo "Skills instaladas em $DEST"
echo "Guia completo: https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/INTEGRATED-APPS-GUIDE.md"
