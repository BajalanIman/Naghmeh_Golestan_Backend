import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";

// Opt-in integration test. Only use a disposable, schema-initialized local DB.
const target = process.env.ACTIVITY_TEST_DATABASE_URL;
test("PATCH /api/activities/:id", { skip: !target }, async (t) => {
  const url = new URL(target);
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/golestan_test_[a-z0-9_]+$/);
  assert.equal(url.search, "");
  process.env.DATABASE_URL = target;
  process.env.JWT_SECRET = randomUUID();
  const { default: db } = await import("../src/config/prisma.js");
  const { default: routes } =
    await import("../src/modules/activity/activity.routes.js");
  const app = express();
  app.use(express.json());
  app.use("/api/activities", routes);
  app.use((err, req, res, next) => {
    res.status(err.statusCode || 500).json({ message: err.message });
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.$disconnect();
  });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/activities/";
  async function actor(role) {
    const user = await db.user.create({
      data: {
        role,
        firstName: "Test",
        lastName: "User",
        email: randomUUID() + "@example.invalid",
      },
    });
    return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, {
      expiresIn: "5m",
    });
  }
  const editor = await actor("EDITOR");
  async function patch(id, data, expected = 200, token = editor) {
    const res = await fetch(base + id, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    assert.equal(res.status, expected, result.message);
    return result.activity;
  }
  const slug = randomUUID();
  const time = (day) => ({
    startAt: "2027-04-" + day + "T17:00:00+02:00",
    endAt: "2027-04-" + day + "T18:00:00+02:00",
  });
  const course = await db.activity.create({
    data: {
      type: "COURSE",
      slug,
      price: 80,
      status: "PUBLISHED",
      capacity: 10,
      translations: {
        create: [
          { language: "EN", title: "Old title", summary: "Keep" },
          { language: "FA", title: "فارسی" },
        ],
      },
      sessions: {
        create: [
          {
            ...time(10),
            title: "Keep",
            capacity: 8,
            location: { create: { name: "Berlin" } },
          },
          time(17),
        ],
      },
    },
    include: { sessions: { orderBy: { startAt: "asc" } }, translations: true },
  });
  const id = course.id;
  const translations = [
    { language: "EN", title: "New title", description: "28.03.2027" },
    { language: "DE", title: "Deutsch" },
  ];
  const sessions = [time(22), time(15)];
  const read = () =>
    db.activity.findUnique({
      where: { id },
      include: {
        translations: { orderBy: { language: "asc" } },
        sessions: { orderBy: { startAt: "asc" } },
      },
    });
  await t.test("Authorization is still enforced", async () => {
    await patch(id, { sessions }, 401, null);
    await patch(id, { sessions }, 403, await actor("USER"));
    await patch(randomUUID(), { sessions }, 404);
  });
  await t.test(
    "Reject invalid or ambiguous bodies before writing",
    async () => {
      const before = await read();
      for (const body of [
        [],
        { sessions: [] },
        { translations: [] },
        { translations: [null] },
        { translations: [translations[0], translations[0]] },
        { translations: [{ language: "IT", title: "No" }] },
        { sessions: [time(12), time(12)] },
        { sessions: [time(31)] },
        { sessions: [{ ...time(12), endAt: time(12).startAt }] },
        { sessions: [null] },
        { sessions: [{ ...time(12), timezone: "Bad/Timezone" }] },
        { sessions: [{ ...time(12), id: "a" }, time(13)] },
        {
          sessions: [
            { ...time(12), id: "a" },
            { ...time(13), id: "a" },
          ],
        },
      ])
        await patch(id, body, 400);
      await patch(id, { slug: "wrong-course", translations, sessions }, 409);
      await patch(id, { translations, sessions: [time(12)] }, 409);
      assert.deepEqual(await read(), before);
    },
  );
  await t.test(
    "Preserve IDs, locations, language omitted from PATCH and publication status",
    async () => {
      const changed = await patch(id, {
        slug,
        status: "DRAFT",
        translations,
        sessions,
      });
      assert.equal(changed.status, "PUBLISHED");
      assert.deepEqual(
        changed.sessions.map((s) => s.id),
        course.sessions.map((s) => s.id),
      );
      assert.equal(changed.sessions[0].startAt, "2027-04-15T15:00:00.000Z");
      assert.equal(changed.sessions[0].location.name, "Berlin");
      assert.equal(changed.sessions[0].capacity, 8);
      assert.equal(changed.translations.length, 3);
      const en = changed.translations.find((t) => t.language === "EN");
      assert.equal(en.summary, "Keep");
      assert.equal(
        en.id,
        course.translations.find((t) => t.language === "EN").id,
      );
      assert.equal(en.description, "28.03.2027");
      assert.equal(
        changed.translations.find((t) => t.language === "FA").title,
        "فارسی",
      );
      const again = await patch(id, { sessions, translations });
      assert.equal(again.sessions.length, 2);
      assert.equal(again.translations.length, 3);
      const scalar = await patch(
        id,
        { isFeatured: true },
        200,
        await actor("ADMIN"),
      );
      assert.equal(scalar.isFeatured, true);
      assert.deepEqual(scalar.sessions, again.sessions);
      assert.equal(scalar.translations.length, 3);
    },
  );
  const empty = await db.activity.create({
    data: { type: "COURSE", slug: randomUUID() },
  });
  await t.test("Failed child write rolls back the full PATCH", async () => {
    await patch(
      empty.id,
      {
        translations,
        price: 25,
        sessions: [{ ...time(13), locationId: randomUUID() }],
      },
      409,
    );
    const item = await db.activity.findUnique({
      where: { id: empty.id },
      include: { translations: true, sessions: true },
    });
    assert.equal(item.price, null);
    assert.equal(item.translations.length + item.sessions.length, 0);
  });
  await t.test(
    "Concurrent first imports create one schedule and reject foreign IDs",
    async () => {
      const [a, b] = await Promise.all([
        patch(empty.id, { sessions, translations }),
        patch(empty.id, { sessions, translations }),
      ]);
      assert.deepEqual(
        a.sessions.map((s) => s.id),
        b.sessions.map((s) => s.id),
      );
      assert.equal(b.sessions.length, 2);
      await patch(id, { sessions: b.sessions }, 409);
    },
  );
  await t.test(
    "Paid registration keeps all its links, history and amounts",
    async () => {
      const order = await db.order.create({
        data: {
          email: "test@example.invalid",
          firstName: "Test",
          status: "PAID",
          subtotal: 80,
          total: 80,
          payments: {
            create: { amount: 80, status: "COMPLETED", provider: "STRIPE" },
          },
          orderItems: {
            create: {
              activityId: id,
              title: "Snapshot",
              unitPrice: 80,
              total: 80,
              registration: {
                create: {
                  activityId: id,
                  status: "CONFIRMED",
                  sessions: {
                    create: course.sessions.map((s) => ({ sessionId: s.id })),
                  },
                },
              },
            },
          },
        },
      });
      const history = () =>
        db.order.findUnique({
          where: { id: order.id },
          include: {
            payments: true,
            orderItems: {
              include: {
                registration: {
                  include: { sessions: { orderBy: { sessionId: "asc" } } },
                },
              },
            },
          },
        });
      const paid = await history();
      const before = await read();
      await patch(
        id,
        {
          price: 1,
          translations: [{ language: "FA", title: "تغییر" }],
          sessions: [time(16), time(23)],
        },
        409,
      );
      assert.deepEqual(await read(), before);
      await patch(id, { translations });
      const edits = course.sessions
        .map((s, i) => ({ id: s.id, ...time(16 + i * 7) }))
        .reverse();
      const changed = await patch(id, { sessions: edits });
      assert.equal(changed.sessions[0].id, course.sessions[0].id);
      assert.equal(changed.sessions[0].startAt, "2027-04-16T15:00:00.000Z");
      assert.deepEqual(await history(), paid);
    },
  );
});
