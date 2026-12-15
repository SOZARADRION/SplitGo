import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { groups, members } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import type { PublicUser } from "./auth.js";

export interface NewMember {
  name: string;
  email?: string | null;
}

const normalizeEmail = (email?: string | null) => (email ? email.trim().toLowerCase() : null);

export async function findMembership(db: Db, groupId: string, userId: string) {
  const [row] = await db
    .select({ id: members.id, groupId: members.groupId })
    .from(members)
    .where(and(eq(members.groupId, groupId), eq(members.userId, userId)));
  return row ?? null;
}

/** Cria o grupo; quem cria entra automaticamente como primeiro participante. */
export async function createGroup(
  db: Db,
  creator: PublicUser,
  input: { name: string; currency?: string; members: NewMember[] },
) {
  const others = input.members
    .map((m) => ({ name: m.name.trim(), email: normalizeEmail(m.email) }))
    .filter((m) => m.email !== creator.email); // o criador já entra abaixo

  const emails = others.map((m) => m.email).filter((e): e is string => !!e);
  if (new Set(emails).size !== emails.length) {
    throw new AppError(409, "DUPLICATE_EMAIL", "E-mail repetido entre os participantes");
  }

  return db.transaction(async (tx) => {
    const [group] = await tx
      .insert(groups)
      .values({ name: input.name.trim(), currency: input.currency ?? "BRL" })
      .returning();
    const created = await tx
      .insert(members)
      .values([
        { groupId: group.id, name: creator.name, email: creator.email, userId: creator.id },
        // Participantes ficam sem conta até entrarem pelo código de convite.
        ...others.map((m) => ({ groupId: group.id, name: m.name, email: m.email })),
      ])
      .returning();
    return { ...group, members: created };
  });
}

/** Grupos dos quais o usuário participa, mais recentes primeiro. */
export async function listGroupsForUser(db: Db, userId: string) {
  const mine = db
    .select({ groupId: members.groupId })
    .from(members)
    .where(eq(members.userId, userId));
  return db
    .select({
      id: groups.id,
      name: groups.name,
      currency: groups.currency,
      createdAt: groups.createdAt,
      memberCount: count(members.id),
    })
    .from(groups)
    .innerJoin(members, eq(members.groupId, groups.id))
    .where(inArray(groups.id, mine))
    .groupBy(groups.id)
    .orderBy(desc(groups.createdAt));
}

export async function getGroup(db: Db, groupId: string) {
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
  if (!group) throw notFound("Grupo");
  const list = await db
    .select()
    .from(members)
    .where(eq(members.groupId, groupId))
    .orderBy(asc(members.createdAt), asc(members.name));
  return { ...group, members: list };
}

export const MAX_MEMBERS_PER_GROUP = 100;

async function assertRoom(db: Db, groupId: string) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(members)
    .where(eq(members.groupId, groupId));
  if (total >= MAX_MEMBERS_PER_GROUP) {
    throw new AppError(400, "GROUP_LIMIT", `Limite de ${MAX_MEMBERS_PER_GROUP} participantes por grupo`);
  }
}

export async function addMember(db: Db, groupId: string, input: NewMember) {
  await assertRoom(db, groupId);
  const email = normalizeEmail(input.email);
  if (email) {
    const [dup] = await db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.groupId, groupId), eq(members.email, email)));
    if (dup) {
      throw new AppError(409, "DUPLICATE_EMAIL", "Já existe um participante com esse e-mail no grupo");
    }
  }
  const [member] = await db
    .insert(members)
    .values({ groupId, name: input.name.trim(), email })
    .returning();
  return member;
}

const inviteNotFound = () => new AppError(404, "INVITE_NOT_FOUND", "Código de convite inválido");

async function groupByInvite(db: Db, code: string) {
  const [group] = await db
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(eq(groups.inviteCode, code.trim().toUpperCase()));
  if (!group) throw inviteNotFound();
  return group;
}

/** Prévia do convite: nome do grupo e participantes, para escolher "quem eu sou". Sem e-mails. */
export async function getInvite(db: Db, code: string) {
  const group = await groupByInvite(db, code);
  const list = await db
    .select({ id: members.id, name: members.name, userId: members.userId })
    .from(members)
    .where(eq(members.groupId, group.id))
    .orderBy(asc(members.createdAt), asc(members.name));
  return {
    groupId: group.id,
    groupName: group.name,
    members: list.map((m) => ({ id: m.id, name: m.name, claimed: m.userId !== null })),
  };
}

/**
 * Entra no grupo pelo código: assume um participante ainda sem conta (`memberId`,
 * ex.: a "Bia" que já tem despesas) ou entra como participante novo.
 * Quem já participa só recebe o grupo de volta.
 */
export async function joinByInvite(db: Db, user: PublicUser, code: string, memberId?: string) {
  const group = await groupByInvite(db, code);
  if (await findMembership(db, group.id, user.id)) return { groupId: group.id };

  if (memberId) {
    const [claimed] = await db
      .update(members)
      .set({ userId: user.id })
      .where(and(eq(members.id, memberId), eq(members.groupId, group.id), isNull(members.userId)))
      .returning({ id: members.id });
    if (!claimed) throw new AppError(409, "MEMBER_TAKEN", "Esse participante já está ligado a outra conta");
    return { groupId: group.id };
  }

  await assertRoom(db, group.id);
  // Sem e-mail: ele não identifica ninguém aqui e colidiria com o de um participante já cadastrado.
  await db.insert(members).values({ groupId: group.id, name: user.name, userId: user.id });
  return { groupId: group.id };
}
