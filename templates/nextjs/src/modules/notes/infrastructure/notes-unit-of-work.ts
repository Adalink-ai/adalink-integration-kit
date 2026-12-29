import { auditTrail } from "@/kernel/audit";
import { withTenant } from "@/kernel/db";
import type { NotesUnitOfWork } from "../application/ports";

export const notesUnitOfWork: NotesUnitOfWork = (principal, work) =>
  withTenant(principal.organizationId, (tx) =>
    work({
      audit: auditTrail(tx, principal),
      notes: {
        async add(note) {
          const { organizationId, memberId } = principal;
          await tx.note.create({ data: { ...note, organizationId, authorMemberId: memberId } });
        },
        listRecent: (limit) =>
          tx.note.findMany({
            select: { id: true, text: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: limit,
          }),
      },
    }),
  );
