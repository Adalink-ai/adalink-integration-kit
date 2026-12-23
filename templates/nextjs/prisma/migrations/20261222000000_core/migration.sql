CREATE TYPE "OrganizationStatus" AS ENUM ('ACTIVE', 'DISABLED');
CREATE TYPE "MemberRole" AS ENUM ('ADMIN', 'EDITOR', 'VIEWER');
CREATE TYPE "MemberStatus" AS ENUM ('ACTIVE', 'REMOVED');
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'DONE', 'DEAD');

CREATE TABLE "organizations" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "status" "OrganizationStatus" NOT NULL DEFAULT 'ACTIVE',
  "first_admin_email" TEXT,
  "sealed_webhook_secret" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "members" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" "MemberRole" NOT NULL,
  "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
  "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "members_organization_id_user_id_key" ON "members"("organization_id", "user_id");
CREATE UNIQUE INDEX "members_organization_id_id_key" ON "members"("organization_id", "id");
ALTER TABLE "members" ADD CONSTRAINT "members_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "audit_log" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "actor_user_id" UUID,
  "action" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "subject_id" TEXT NOT NULL,
  "metadata" JSONB NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_log_organization_id_occurred_at_idx" ON "audit_log"("organization_id", "occurred_at");

CREATE TABLE "outbox" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "topic" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "author_user_id" UUID,
  "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outbox_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "outbox_status_next_attempt_at_idx" ON "outbox"("status", "next_attempt_at");
CREATE INDEX "outbox_organization_id_idx" ON "outbox"("organization_id");

CREATE TABLE "delivery_credentials" (
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "sealed_token" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "delivery_credentials_pkey" PRIMARY KEY ("organization_id", "user_id")
);

CREATE TABLE "webhook_events" (
  "organization_id" UUID NOT NULL,
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("organization_id", "id")
);

-- Isolamento entre organizações. FORCE vale também para o dono da tabela.
-- NULLIF: depois da primeira transação, a conexão do pool devolve '' em vez de NULL, e ''::uuid é erro.
CREATE FUNCTION enable_tenant_rls(target regclass, tenant_column text DEFAULT 'organization_id') RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  rule text := format('%I = NULLIF(current_setting(''app.organization_id'', true), '''')::uuid', tenant_column);
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', target);
  EXECUTE format('CREATE POLICY tenant ON %s USING (%s) WITH CHECK (%s)', target, rule, rule);
END $$;
REVOKE ALL ON FUNCTION enable_tenant_rls(regclass, text) FROM PUBLIC;

SELECT enable_tenant_rls('organizations', 'id');
SELECT enable_tenant_rls('members');
SELECT enable_tenant_rls('audit_log');
SELECT enable_tenant_rls('outbox');
SELECT enable_tenant_rls('delivery_credentials');
SELECT enable_tenant_rls('webhook_events');

-- O worker precisa saber quais organizações têm trabalho sem ler dado de nenhuma. A função roda como o dono,
-- que ganha leitura nas duas tabelas, e devolve só ids.
CREATE POLICY owner_reads ON "outbox" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_reads ON "delivery_credentials" FOR SELECT TO CURRENT_USER USING (true);
CREATE FUNCTION organizations_with_work() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o.organization_id FROM outbox o
  WHERE o.status = 'PENDING' AND o.next_attempt_at <= now()
    AND (o.author_user_id IS NULL OR o.created_at < now() - interval '7 days' OR EXISTS (
      SELECT 1 FROM delivery_credentials c
      WHERE c.organization_id = o.organization_id AND c.user_id = o.author_user_id AND c.expires_at > now()))
  UNION
  SELECT c.organization_id FROM delivery_credentials c WHERE c.expires_at <= now()
$$;
REVOKE ALL ON FUNCTION organizations_with_work() FROM PUBLIC;

-- Permissões mínimas da aplicação. A trilha só recebe linha nova: nem a aplicação consegue reescrevê-la.
GRANT USAGE ON SCHEMA public TO app_runtime;
GRANT EXECUTE ON FUNCTION organizations_with_work() TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "organizations", "members", "outbox" TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "delivery_credentials" TO app_runtime;
GRANT SELECT, INSERT ON "audit_log", "webhook_events" TO app_runtime;
