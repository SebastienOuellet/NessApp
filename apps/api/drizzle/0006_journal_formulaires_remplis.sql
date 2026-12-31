ALTER TABLE "audit_log" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
-- Les formulaires déjà remplis entrent aussi au journal, à leur date.
INSERT INTO "audit_log" ("at", "center_id", "action", "entity", "entity_id") SELECT "signed_at", "center_id", 'fill-form', 'client', "client_id" FROM "form_responses";
