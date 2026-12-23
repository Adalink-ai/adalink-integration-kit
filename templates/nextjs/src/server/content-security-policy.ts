export function contentSecurityPolicy(nonce: string, isDevelopment: boolean): string {
  // O React usa eval em desenvolvimento, para montar a pilha de erro.
  const developmentOnly = isDevelopment ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${developmentOnly}`,
    `style-src 'self' ${isDevelopment ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // O Astryx posiciona elementos pelo atributo style. Atributo não carrega arquivo nem seleciona outro elemento.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
