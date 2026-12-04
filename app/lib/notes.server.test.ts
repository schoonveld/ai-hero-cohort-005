import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { UserRole } from "~/db/schema";
import { MAX_NOTE_LENGTH } from "./notes";
import { getNote, listNotes, saveNote } from "./notes.server";
import { approveRefundRequest, raiseRefundRequest } from "./refunds.server";
import {
  fakeNotifications,
  type FakeNotifications,
} from "./notifications.fake.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);
const LATER = new Date(2026, 9, 6, 13, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonIds: number[];
let notifications: FakeNotifications;

beforeEach(() => {
  db = createTestDb();
  notifications = fakeNotifications();
  base = seedBaseData(db);

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  lessonIds = [1, 2].map(
    (position) =>
      db
        .insert(schema.lessons)
        .values({ moduleId: module.id, title: `Lesson ${position}`, position })
        .returning()
        .get().id
  );
});

function addStudent(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: UserRole.Student,
    })
    .returning()
    .get();
}

describe("saving a Note", () => {
  it("writes the Note with the body trimmed", () => {
    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "  The bit at 4:10 is the key.  ",
      NOW
    );

    expect(result).toMatchObject({
      ok: true,
      note: {
        userId: base.user.id,
        lessonId: lessonIds[0],
        body: "The bit at 4:10 is the key.",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      },
    });
  });

  it("replaces the body and moves the last edited time on", () => {
    saveNote(db, base.user.id, lessonIds[0], "First thoughts.", NOW);

    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "Second thoughts.",
      LATER
    );

    expect(result).toMatchObject({
      ok: true,
      note: {
        body: "Second thoughts.",
        createdAt: NOW.toISOString(),
        updatedAt: LATER.toISOString(),
      },
    });
  });

  it("never leaves the Student with two Notes on one Lesson", () => {
    saveNote(db, base.user.id, lessonIds[0], "First thoughts.", NOW);
    saveNote(db, base.user.id, lessonIds[0], "Second thoughts.", LATER);

    expect(listNotes(db, base.user.id)).toHaveLength(1);
  });

  it("keeps the characters the Student typed as text", () => {
    saveNote(db, base.user.id, lessonIds[0], "# not a heading\n* not a list", NOW);

    expect(getNote(db, base.user.id, lessonIds[0])).toMatchObject({
      body: "# not a heading\n* not a list",
    });
  });

  it("accepts a Note of exactly the cap", () => {
    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "a".repeat(MAX_NOTE_LENGTH),
      NOW
    );

    expect(result).toMatchObject({ ok: true });
  });

  it("refuses a Note over the cap with a message, leaving the stored Note alone", () => {
    saveNote(db, base.user.id, lessonIds[0], "First thoughts.", NOW);

    const result = saveNote(
      db,
      base.user.id,
      lessonIds[0],
      "a".repeat(MAX_NOTE_LENGTH + 1),
      LATER
    );

    expect(result).toMatchObject({
      ok: false,
      error: "A note must be 2,000 characters or fewer.",
    });
    expect(getNote(db, base.user.id, lessonIds[0])).toMatchObject({
      body: "First thoughts.",
      updatedAt: NOW.toISOString(),
    });
  });

  it("refuses an empty Note", () => {
    expect(saveNote(db, base.user.id, lessonIds[0], "   ", NOW)).toMatchObject({
      ok: false,
    });
    expect(getNote(db, base.user.id, lessonIds[0])).toBeUndefined();
  });
});

describe("reading a Note", () => {
  it("returns nothing when the Student has written none", () => {
    expect(getNote(db, base.user.id, lessonIds[0])).toBeUndefined();
  });

  it("does not return another Student's Note on the same Lesson", () => {
    const other = addStudent("Priya");
    saveNote(db, other.id, lessonIds[0], "Priya's own note.", NOW);

    expect(getNote(db, base.user.id, lessonIds[0])).toBeUndefined();
  });
});

describe("listing a Student's Notes", () => {
  it("lists them last edited first, with the Lesson and Course each belongs to", () => {
    saveNote(db, base.user.id, lessonIds[0], "On lesson one.", NOW);
    saveNote(db, base.user.id, lessonIds[1], "On lesson two.", LATER);

    expect(listNotes(db, base.user.id)).toMatchObject([
      {
        lessonId: lessonIds[1],
        lessonTitle: "Lesson 2",
        body: "On lesson two.",
        courseTitle: base.course.title,
        courseSlug: base.course.slug,
      },
      { lessonId: lessonIds[0], body: "On lesson one." },
    ]);
  });

  it("shows only the Student's own Notes", () => {
    const other = addStudent("Priya");
    saveNote(db, other.id, lessonIds[0], "Priya's own note.", NOW);
    saveNote(db, base.user.id, lessonIds[1], "My own note.", NOW);

    expect(listNotes(db, base.user.id)).toMatchObject([
      { lessonId: lessonIds[1], body: "My own note." },
    ]);
  });
});

describe("after a Refund is approved", () => {
  it("keeps the Student's Notes", async () => {
    const platformAdmin = db
      .insert(schema.users)
      .values({
        name: "Pat Admin",
        email: "pat@example.com",
        role: UserRole.Admin,
      })
      .returning()
      .get();

    const purchase = db
      .insert(schema.purchases)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 7900,
        createdAt: new Date(2026, 9, 3, 12, 0, 0).toISOString(),
      })
      .returning()
      .get();
    db.insert(schema.enrollments)
      .values({ userId: base.user.id, courseId: base.course.id })
      .run();

    saveNote(db, base.user.id, lessonIds[0], "Worth coming back to.", NOW);

    const raised = await raiseRefundRequest(
      db,
      purchase.id,
      base.user.id,
      "It was not what I expected.",
      NOW,
      notifications
    );
    if (!raised.ok) throw new Error(raised.error);

    await approveRefundRequest(
      db,
      raised.refundRequestId,
      platformAdmin.id,
      null,
      LATER,
      notifications
    );

    expect(getNote(db, base.user.id, lessonIds[0])).toMatchObject({
      body: "Worth coming back to.",
    });
  });
});
