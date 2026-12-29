const RULES = [
  ["chave privada", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ["chave da AWS", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["token do GitHub", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ["token do Adaflow", /\bada_[A-Za-z0-9_-]{24,}/],
  ["segredo de webhook", /\bwhsec_[A-Za-z0-9+/=_-]{24,}/],
  ["chave de provedor", /\b(?:sk|rk)(?:-ant|-proj|_live|_test)?[-_][A-Za-z0-9_-]{24,}/],
  ["chave do Google", /\bAIza[0-9A-Za-z_-]{35}/],
  ["chave do Resend", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["token do Slack", /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/],
];
const DATABASE_URL = /\bpostgres(?:ql)?:\/\/[^\s:/@]+:([^\s@]+)@([^\s:/?"'`]+)/g;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const ENV_FILE = /(^|\/)\.env(?!\.example$)[^/]*$/;

/**
 * Nunca devolve o valor encontrado: a saída do gate vai para o log do CI.
 * @param {{ path: string, content: string }} file
 * @returns {string[]}
 */
export function findSecrets({ path, content }) {
  if (ENV_FILE.test(path)) return [`${path}: arquivo de ambiente não entra no repositório`];
  return content.split("\n").flatMap((line, index) => {
    const found = RULES.filter(([, pattern]) => pattern.test(line)).map(([label]) => label);
    const remote = [...line.matchAll(DATABASE_URL)].some(([, , host]) => !LOCAL_HOSTS.has(host));
    if (remote) found.push("senha de banco");
    return found.map((label) => `${path}:${index + 1}: parece ${label}`);
  });
}
