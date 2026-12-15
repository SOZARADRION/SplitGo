-- Grupos existentes ganham um código antes de a coluna virar obrigatória.
-- 10 caracteres hexadecimais aleatórios (40 bits); grupos novos usam newInviteCode() no código.
ALTER TABLE "groups" ADD COLUMN "invite_code" text;--> statement-breakpoint
UPDATE "groups" SET "invite_code" = upper(substr(md5(random()::text || "id"::text), 1, 10)) WHERE "invite_code" IS NULL;--> statement-breakpoint
ALTER TABLE "groups" ALTER COLUMN "invite_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_invite_code_uq" UNIQUE("invite_code");
