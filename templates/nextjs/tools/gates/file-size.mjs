export const MAX_LINES = 300;

const CODE = /\.(?:ts|tsx|mjs|css)$/;

export function findLongFiles({ path, content }) {
  if (!CODE.test(path)) return [];
  const lines = content.trimEnd().split("\n").length;
  return lines > MAX_LINES ? [`${path}: ${lines} linhas, acima do limite de ${MAX_LINES}`] : [];
}
