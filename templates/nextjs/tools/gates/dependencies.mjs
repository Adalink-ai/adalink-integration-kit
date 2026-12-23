const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const ACTION = /^\s*(?:-\s*)?uses:\s*([^\s#]+)/;
const IMAGE = /^\s*(?:-\s*)?image:\s*([^\s#]+)/;

/** Versão exata e motivo registrado. `workspace:` só existe dentro do kit; o gerador troca pela versão publicada. */
export function findLooseDependencies(manifest, reasons) {
  const declared = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies };
  const problems = Object.entries(declared).flatMap(([name, version]) => [
    ...(EXACT.test(version) || version.startsWith("workspace:")
      ? []
      : [`package.json: ${name} precisa de versão exata, não "${version}"`]),
    ...(reasons[name] ? [] : [`tools/gates/allowed-dependencies.json: falta o motivo de ${name}`]),
  ]);
  const stale = Object.keys(reasons).filter((name) => !(name in declared));
  return [...problems, ...stale.map((name) => `tools/gates/allowed-dependencies.json: ${name} não é mais usado`)];
}

/** Tag de action e de imagem pode ser trocada por quem a publica; SHA e digest, não. */
export function findUnpinnedSupply({ path, content }) {
  if (!/\.ya?ml$/.test(path)) return [];
  return content.split("\n").flatMap((line, index) => {
    const action = ACTION.exec(line)?.[1];
    if (action && !action.startsWith("./") && !/@[0-9a-f]{40}$/.test(action)) {
      return [`${path}:${index + 1}: fixe a action pelo SHA de 40 caracteres`];
    }
    const image = IMAGE.exec(line)?.[1];
    if (image && !/@sha256:[0-9a-f]{64}$/.test(image)) return [`${path}:${index + 1}: fixe a imagem por @sha256`];
    return [];
  });
}
