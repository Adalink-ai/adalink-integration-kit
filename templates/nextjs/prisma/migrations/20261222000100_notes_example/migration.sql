CREATE TABLE "notes" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "author_member_id" UUID NOT NULL,
  "text" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notes_organization_id_created_at_idx" ON "notes"("organization_id", "created_at");
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_author_member_id_fkey"
  FOREIGN KEY ("organization_id", "author_member_id") REFERENCES "members"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

SELECT enable_tenant_rls('notes');
GRANT SELECT, INSERT ON "notes" TO app_runtime;
