import { test, after } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { database, openDatabase } from "../lib/server/database";
import { accounts, activities as activityRows, profiles } from "../lib/server/schema";
import {
  setupAccount,
  authenticate,
  reserveLoginAttempt,
} from "../lib/server/credentials";
import {
  snapshot,
  mutate,
  listProfiles,
  ownedProfile,
  editProfile,
} from "../lib/server/store";
import {
  validateActivityInput,
  validateBackup,
  validateActivityRecords,
  makeBackup,
  readActivities,
  ACTIVITY_STORAGE_KEY,
  nextOccurrenceDate,
} from "../lib/activities";
const directory = mkdtempSync(join(tmpdir(), "oquefazer-tests-"));
process.env.SESSION_SECRET = crypto.randomUUID();
process.env.SQLITE_PATH = join(directory, "database.sqlite");
const input = {
  title: "Ler um livro",
  description: "Descrição",
  category: "Livros",
  status: "Quero fazer",
  imageUrl: "",
  linkUrl: "",
};
const password = "test-only-" + crypto.randomUUID();
let accountId: string, first: string, second: string;
after(() => {
  database().sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});

test("validadores rejeitam categorias, status, URLs, datas, duplicatas e conteúdo inválido", () => {
  assert.equal(validateActivityInput(input).title, input.title);
  assert.equal(
    validateActivityInput({ ...input, category: "Anotações e observações" }).category,
    "Anotações e observações",
  );
  for (const category of ["Financeiro", "Dev&TI"] as const) {
    assert.equal(validateActivityInput({ ...input, category }).category, category);
  }
  assert.equal(validateActivityInput(input).recurrence, "none");
  assert.equal(validateActivityInput(input).priority, "B");
  for (const priority of ["A", "B", "C"] as const) {
    assert.equal(validateActivityInput({ ...input, priority }).priority, priority);
  }
  for (const change of [
    { category: "inválida" },
    { status: "inválido" },
    { priority: "D" },
    { priority: null },
    { title: " " },
    { description: 1 },
    { title: "x".repeat(121) },
    { linkUrl: "javascript:alert(1)" },
    { imageUrl: "x".repeat(4097) },
    { recurrence: "sometimes" },
    { recurrence: "custom", recurrenceInterval: 0 },
    { recurrence: "custom", recurrenceInterval: 3651 },
  ]) {
    assert.throws(() => validateActivityInput({ ...input, ...change }));
  }
  assert.throws(() => validateActivityInput(null));
  assert.throws(() => validateBackup({ version: 2 }));
  assert.throws(() =>
    validateActivityRecords([
      { ...input, id: "a", createdAt: "ontem", updatedAt: "hoje" },
    ]),
  );
});
test("setup atômico cria exatamente dois perfis, senha Argon2id e recusa nova conta", async () => {
  await assert.rejects(setupAccount("user", "curta", ["Um", "Dois"]));
  assert.equal(database().db.select().from(accounts).all().length, 0);
  await setupAccount("shared", password, ["Pessoa um", "Pessoa dois"]);
  const account = database().db.select().from(accounts).get()!;
  accountId = account.id;
  assert.ok(account.passwordHash.startsWith("$argon2id$"));
  assert.ok(!account.passwordHash.includes(password));
  const choices = listProfiles(accountId);
  assert.equal(choices.length, 2);
  [first, second] = choices.map((p) => p.id);
  await assert.rejects(setupAccount("another", password, ["Três", "Quatro"]));
  assert.equal(database().db.select().from(accounts).all().length, 1);
});
test("autenticação aceita credenciais corretas e rejeita usuário/senha inválidos", async () => {
  assert.equal((await authenticate("shared", password)).id, accountId);
  await assert.rejects(authenticate("shared", "errada"));
  await assert.rejects(authenticate("inexistente", password));
});
test("CRUD mantém isolamento, valida autorização e detecta gravações concorrentes", () => {
  let state = mutate(accountId, first, 0, "create", input);
  const id = state.activities[0].id;
  assert.equal(state.revision, 1);
  assert.equal(state.activities[0].priority, "B");
  assert.equal(snapshot(accountId, second).activities.length, 0);
  assert.equal(snapshot(accountId, second).completions.length, 0);
  assert.throws(() => ownedProfile("outra-conta", first));
  assert.throws(() => mutate(accountId, second, 0, "update", input, id));
  assert.throws(() => mutate(accountId, first, 0, "delete", null, id));
  state = mutate(
    accountId,
    first,
    1,
    "update",
    { title: "Atualizada", status: "Concluído", category: "Filmes e séries", priority: "A" },
    id,
  );
  assert.equal(state.activities[0].title, "Atualizada");
  assert.equal(state.activities[0].status, "Concluído");
  assert.equal(state.activities[0].priority, "A");
  assert.equal(state.completions.filter((completion) => completion.activityId === id).length, 1);
  assert.throws(() =>
    mutate(accountId, first, 2, "update", { category: "inválida" }, id),
  );
  assert.throws(() =>
    mutate(accountId, first, 2, "update", { priority: "D" }, id),
  );
  assert.equal(snapshot(accountId, first).revision, 2);
  assert.equal(snapshot(accountId, first).activities[0].priority, "A");
  state = mutate(accountId, first, 2, "delete", null, id);
  assert.equal(state.activities.length, 0);
  assert.equal(state.completions.filter((completion) => completion.activityId === id).length, 0);
});
test("backup v3 mantém prioridade e histórico, substitui apenas o perfil e importa v1/v2", () => {
  let one = mutate(accountId, first, 3, "create", { ...input, priority: "A" });
  one = mutate(accountId, first, one.revision, "update", { status: "Concluído" }, one.activities[0].id, "2024-02-29");
  assert.equal(one.activities[0].priority, "A");
  const two = mutate(accountId, second, 0, "create", {
    ...input,
    title: "Outra lista",
  });
  const backup = validateBackup(JSON.parse(JSON.stringify(makeBackup(one.activities, one.completions))));
  assert.equal(backup.version, 3);
  assert.equal(backup.activities[0].priority, "A");
  const imported = mutate(accountId, second, two.revision, "replace", backup);
  assert.deepEqual(imported.activities, one.activities); // Same IDs can safely exist in independent profiles.
  assert.deepEqual(imported.completions, one.completions);
  assert.deepEqual(snapshot(accountId, first).activities, one.activities);
  assert.deepEqual(snapshot(accountId, second).completions, one.completions);
  const invalid = {
    ...backup,
    activities: [
      ...backup.activities,
      { ...backup.activities[0], id: "invalid", status: "no" },
    ],
  };
  assert.throws(() =>
    mutate(accountId, second, imported.revision, "replace", invalid),
  );
  assert.deepEqual(snapshot(accountId, second), {
    activities: imported.activities,
    completions: imported.completions,
    revision: imported.revision,
  });
  const legacy = validateBackup({
    version: 1,
    exportedAt: new Date().toISOString(),
    activities: one.activities.map((activity) => {
      const record: Record<string, unknown> = { ...activity };
      delete record.recurrence;
      delete record.recurrenceInterval;
      delete record.nextOccurrenceOn;
      delete record.recurrenceAnchorDay;
      return record;
    }),
  });
  assert.equal(legacy.activities[0].recurrence, "none");
  assert.equal(legacy.activities[0].priority, "B");
  assert.deepEqual(legacy.completions, []);
  const legacyV2 = validateBackup({
    version: 2,
    exportedAt: new Date().toISOString(),
    activities: one.activities.map((activity) => {
      const record: Record<string, unknown> = { ...activity };
      delete record.priority;
      return record;
    }),
    completions: one.completions,
  });
  assert.equal(legacyV2.version, 3);
  assert.equal(legacyV2.activities[0].priority, "B");
  assert.deepEqual(legacyV2.completions, one.completions);
  assert.throws(() =>
    validateActivityRecords([...one.activities, ...one.activities]),
  );
});
test("recorrência diária, semanal, mensal, edição, conclusão, reabertura e histórico", () => {
  assert.equal(nextOccurrenceDate("2024-02-28", "daily", null), "2024-02-29");
  assert.equal(nextOccurrenceDate("2026-11-22", "weekly", null), "2026-11-29");
  assert.equal(nextOccurrenceDate("2024-01-31", "monthly", null, 31), "2024-02-29");
  assert.equal(nextOccurrenceDate("2024-02-29", "monthly", null, 31), "2024-03-31");
  assert.equal(nextOccurrenceDate("2026-11-23", "custom", 4), "2026-11-27");

  let state = snapshot(accountId, first);
  state = mutate(accountId, first, state.revision, "create", {
    ...input,
    title: "Revisão diária",
    recurrence: "daily",
    recurrenceInterval: null,
  }, undefined, "2024-02-28");
  const daily = state.activities.find((activity) => activity.title === "Revisão diária")!;
  state = mutate(accountId, first, state.revision, "update", { status: "Concluído" }, daily.id, "2024-02-28");
  const dailyCompleted = state.activities.find((activity) => activity.id === daily.id)!;
  assert.equal(dailyCompleted.nextOccurrenceOn, "2024-02-29");
  assert.equal(state.completions.filter((completion) => completion.activityId === daily.id).length, 1);

  const repeated = mutate(accountId, first, state.revision, "update", { status: "Concluído" }, daily.id, "2024-02-28");
  assert.equal(repeated.completions.filter((completion) => completion.activityId === daily.id).length, 1);
  assert.throws(() => mutate(accountId, first, state.revision, "update", { status: "Concluído" }, daily.id, "2024-02-28"));

  const beforeDue = snapshot(accountId, first, "2024-02-28");
  assert.equal(beforeDue.activities.find((activity) => activity.id === daily.id)?.status, "Concluído");
  const due = snapshot(accountId, first, "2024-02-29");
  assert.equal(due.activities.find((activity) => activity.id === daily.id)?.status, "Quero fazer");
  assert.equal(due.activities.find((activity) => activity.id === daily.id)?.nextOccurrenceOn, null);
  assert.equal(due.completions.filter((completion) => completion.activityId === daily.id).length, 1);

  state = mutate(accountId, first, due.revision, "update", { status: "Concluído" }, daily.id, "2024-02-29");
  const latestDailyCompletion = state.completions.find((completion) => completion.activityId === daily.id)!;
  state = mutate(accountId, first, state.revision, "update", { recurrence: "weekly", recurrenceInterval: null }, daily.id, "2024-02-29");
  assert.equal(state.activities.find((activity) => activity.id === daily.id)?.nextOccurrenceOn, "2024-03-07");
  assert.equal(state.completions.filter((completion) => completion.activityId === daily.id).length, 2);
  state = mutate(accountId, first, state.revision, "update", {
    status: "Em andamento",
    completionId: latestDailyCompletion.id,
  }, daily.id, "2024-03-01");
  assert.equal(state.activities.find((activity) => activity.id === daily.id)?.nextOccurrenceOn, null);
  assert.ok(state.completions.find((completion) => completion.id === latestDailyCompletion.id)?.reopenedAt);
  state = mutate(accountId, first, state.revision, "update", {
    recurrence: "custom",
    recurrenceInterval: 3,
  }, daily.id, "2024-03-01");
  state = mutate(accountId, first, state.revision, "update", {
    recurrence: "none",
    recurrenceInterval: null,
  }, daily.id, "2024-03-01");
  assert.equal(state.completions.filter((completion) => completion.activityId === daily.id).length, 2);

  let monthly = mutate(accountId, first, state.revision, "create", {
    ...input,
    title: "Encontro mensal",
    recurrence: "monthly",
    recurrenceInterval: null,
  }, undefined, "2024-01-31");
  const monthlyId = monthly.activities.find((activity) => activity.title === "Encontro mensal")!.id;
  monthly = mutate(accountId, first, monthly.revision, "update", { status: "Concluído" }, monthlyId, "2024-01-31");
  assert.equal(monthly.activities.find((activity) => activity.id === monthlyId)?.nextOccurrenceOn, "2024-02-29");
  const monthlyDue = snapshot(accountId, first, "2024-02-29");
  assert.equal(monthlyDue.activities.find((activity) => activity.id === monthlyId)?.status, "Quero fazer");
  monthly = mutate(accountId, first, monthlyDue.revision, "update", { status: "Concluído" }, monthlyId, "2024-02-29");
  assert.equal(monthly.activities.find((activity) => activity.id === monthlyId)?.nextOccurrenceOn, "2024-03-31");
});
test("migração local preserva IDs e datas, é repetível e conflitos revertem a transação", () => {
  const before = snapshot(accountId, first);
  const record = {
    ...before.activities[0],
    id: "legacy-id",
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-02T00:00:00.000Z",
  };
  const local = JSON.stringify([record]);
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => {
          assert.equal(key, ACTIVITY_STORAGE_KEY);
          return local;
        },
      },
    },
  });
  try {
    const state = mutate(
      accountId,
      first,
      before.revision,
      "merge",
      readActivities(),
    );
    assert.equal(state.imported, 1);
    assert.deepEqual(
      state.activities.find((a) => a.id === record.id),
      record,
    );
    const repeated = mutate(
      accountId,
      first,
      state.revision,
      "merge",
      readActivities(),
    );
    assert.equal(repeated.skipped, 1);
    assert.equal(repeated.imported, 0);
    assert.throws(() =>
      mutate(accountId, first, repeated.revision, "merge", [
        { ...record, id: "insert-before-conflict" },
        { ...record, title: "Conflito" },
      ]),
    );
    assert.deepEqual(snapshot(accountId, first), {
      activities: repeated.activities,
      completions: repeated.completions,
      revision: repeated.revision,
    });
    assert.equal(window.localStorage.getItem(ACTIVITY_STORAGE_KEY), local);
  } finally {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: previousWindow,
    });
  }
});
test("edição de perfis valida propriedade, nome e avatar", () => {
  editProfile(accountId, first, { name: "Novo nome", avatar: "star" });
  assert.equal(listProfiles(accountId)[0].name, "Novo nome");
  assert.throws(() =>
    editProfile(accountId, first, { name: "", avatar: "star" }),
  );
  assert.throws(() =>
    editProfile("foreign", first, { name: "Um", avatar: "star" }),
  );
});
test("migração incremental 0004 preserva atividades antigas com prioridade B", () => {
  const legacyDirectory = join(directory, "legacy-migrations");
  mkdirSync(join(legacyDirectory, "meta"), { recursive: true });
  for (const name of [
    "0000_initial.sql",
    "0001_add-notes-category.sql",
    "0002_add-recurrence-history.sql",
    "0003_black_rocket_racer.sql",
  ]) {
    copyFileSync(join(process.cwd(), "drizzle", name), join(legacyDirectory, name));
  }
  writeFileSync(
    join(legacyDirectory, "meta", "_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "sqlite",
      entries: [
        { idx: 0, version: "6", when: 1794587426348, tag: "0000_initial", breakpoints: true },
        { idx: 1, version: "6", when: 1795099508403, tag: "0001_add-notes-category", breakpoints: true },
        { idx: 2, version: "6", when: 1795441889242, tag: "0002_add-recurrence-history", breakpoints: true },
        { idx: 3, version: "6", when: 1796818163523, tag: "0003_black_rocket_racer", breakpoints: true },
      ],
    }),
  );

  const filename = join(directory, "legacy-upgrade.sqlite");
  const legacy = new Database(filename);
  try {
    legacy.pragma("foreign_keys = ON");
    migrate(drizzle(legacy), { migrationsFolder: legacyDirectory });
    legacy.exec(`
      INSERT INTO accounts (id, username, password_hash, created_at)
        VALUES ('legacy-account', 'legacy', 'unused', '2024-01-01T00:00:00.000Z');
      INSERT INTO profiles (id, account_id, name, avatar, display_order, revision)
        VALUES ('legacy-profile', 'legacy-account', 'Legado', 'compass', 0, 0);
      INSERT INTO activities (
        id, profile_id, title, description, category, status, image_url, link_url,
        created_at, updated_at, recurrence, recurrence_interval, next_occurrence_on, recurrence_anchor_day
      ) VALUES (
        'legacy-activity', 'legacy-profile', 'Registro antigo', '', 'Outros', 'Quero fazer', '', '',
        '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z', 'none', NULL, NULL, NULL
      );
    `);
  } finally {
    legacy.close();
  }

  const upgraded = openDatabase(filename);
  try {
    const row = upgraded.sqlite
      .prepare("select title, priority from activities where id = ?")
      .get("legacy-activity") as { title: string; priority: string };
    assert.deepEqual(row, { title: "Registro antigo", priority: "B" });
    assert.deepEqual(upgraded.sqlite.pragma("integrity_check"), [
      { integrity_check: "ok" },
    ]);
    assert.equal(
      (
        upgraded.sqlite
          .prepare("select count(*) as n from __drizzle_migrations")
          .get() as { n: number }
      ).n,
      5,
    );
  } finally {
    upgraded.sqlite.close();
  }
});
test("migrações são idempotentes e mantêm integridade, índices e registros", () => {
  const original = snapshot(accountId, first);
  const migrationsBefore = (
    database().sqlite
      .prepare("select count(*) as n from __drizzle_migrations")
      .get() as { n: number }
  ).n;
  const reopened = openDatabase(process.env.SQLITE_PATH!);
  try {
    assert.equal(reopened.db.select().from(accounts).all().length, 1);
    assert.equal(reopened.db.select().from(profiles).all().length, 2);
    assert.deepEqual(reopened.sqlite.pragma("foreign_key_check"), []);
    assert.deepEqual(reopened.sqlite.pragma("integrity_check"), [
      { integrity_check: "ok" },
    ]);
    assert.throws(() =>
      reopened.db
        .insert(profiles)
        .values({ id: "third", accountId, name: "Third", displayOrder: 2 })
        .run(),
    );
    assert.throws(() =>
      reopened.db
        .insert(profiles)
        .values({
          id: "orphan",
          accountId: "missing",
          name: "Orphan",
          displayOrder: 0,
        })
        .run(),
    );
    assert.deepEqual(snapshot(accountId, first), original);
    const timestamp = new Date().toISOString();
    reopened.db
      .insert(activityRows)
      .values({
        id: "notes-category",
        profileId: first,
        title: "Registrar uma observação",
        description: "",
        category: "Anotações e observações",
        status: "Quero fazer",
        imageUrl: "",
        linkUrl: "",
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();
    assert.equal(
      (
        reopened.sqlite
          .prepare("select category from activities where profile_id = ? and id = ?")
          .get(first, "notes-category") as { category: string }
      ).category,
      "Anotações e observações",
    );
    assert.equal(
      (
        reopened.sqlite
          .prepare("select priority from activities where profile_id = ? and id = ?")
          .get(first, "notes-category") as { priority: string }
      ).priority,
      "B",
    );
    assert.throws(() =>
      reopened.db
        .insert(activityRows)
        .values({
          id: "invalid-priority",
          profileId: first,
          title: "Prioridade inválida",
          description: "",
          category: "Outros",
          status: "Quero fazer",
          priority: "D" as "A",
          imageUrl: "",
          linkUrl: "",
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run(),
    );
    assert.equal(
      (
        reopened.sqlite
          .prepare("select count(*) as n from __drizzle_migrations")
          .get() as { n: number }
      ).n,
      migrationsBefore,
    );
  } finally {
    reopened.sqlite.close();
  }
});
test("limite persiste, isola credenciais e expira", async () => {
  const now = Date.now() + 60 * 60 * 1000;
  for (let i = 0; i < 5; i++) reserveLoginAttempt("wrong", now);
  assert.throws(() => reserveLoginAttempt("wrong", now), /Muitas tentativas/);
  reserveLoginAttempt("correct", now);
  const other = openDatabase(process.env.SQLITE_PATH!);
  try {
    assert.equal((other.sqlite.prepare("select count from login_attempts where key = ?").get("login:credential:wrong") as { count: number }).count, 5);
  } finally { other.sqlite.close(); }
  reserveLoginAttempt("wrong", now + 15 * 60_000);
  for (let i = 0; i < 119; i++) reserveLoginAttempt(`guess-${i}`, now + 15 * 60_000);
  assert.throws(() => reserveLoginAttempt("new", now + 15 * 60_000), /Muitas tentativas/);
  reserveLoginAttempt("new", now + 16 * 60_000);
  await assert.rejects(authenticate("shared", "wrong"));
  assert.equal((await authenticate("shared", password)).id, accountId);
});
