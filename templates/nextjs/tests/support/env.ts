/** Ambiente de teste. Os endereços terminam em .test, que nunca resolve: chamada real à rede falha na hora. */
export const validEnv = {
  APP_URL: "https://app.test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://app_runtime:app_runtime@127.0.0.1:5432/app_test",
  DATA_ENCRYPTION_KEY: "chave-de-dados-usada-somente-em-testes",
  ADAFLOW_URL: "https://adaflow.test",
  ADAFLOW_GATEWAY_URL: "https://gateway.test",
  ADAFLOW_JWT_ISSUER: "https://adaflow.test",
  ADAFLOW_APP_SLUG: "app-de-teste",
  ADAFLOW_SSO_REDIRECT_HOSTS: "app.test",
  ADAFLOW_SESSION_SECRET: "chave-de-sessao-usada-somente-em-testes",
};
