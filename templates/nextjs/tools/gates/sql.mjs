const CODE = /^src\/.*\.tsx?$/;
const UNSAFE = /\$(?:queryRawUnsafe|executeRawUnsafe)\b|\bPrisma\.raw\b/;
const RAW = /\$(?:queryRaw|executeRaw)\b/;
const RAW_ALLOWED = /^src\/(?:kernel\/|modules\/[^/]+\/infrastructure\/)/;

/** SQL montado por texto nunca; SQL parametrizado só no kernel e na infraestrutura dos módulos. */
export function findMisplacedSql({ path, content }) {
  if (!CODE.test(path) || path.startsWith("src/generated/")) return [];
  return content.split("\n").flatMap((line, index) => {
    const place = `${path}:${index + 1}`;
    if (UNSAFE.test(line)) return [`${place}: SQL montado por texto não é permitido; use $queryRaw com template`];
    if (RAW.test(line) && !RAW_ALLOWED.test(path)) return [`${place}: SQL só em src/kernel ou em infrastructure/`];
    return [];
  });
}
