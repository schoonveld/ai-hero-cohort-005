import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { UserRole } from "~/db/schema";
import {
  isLessonBookmarked,
  listBookmarks,
  toggleBookmark,
} from "./bookmarks.server";
import {
  approveRefundRequest,
  raiseRefundRequest,
} from "./refunds.server";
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

describe("toggling a Bookmark", () => {
  it("bookmarks a Lesson the Student has not bookmarked", () => {
    expect(toggleBookmark(db, base.user.id, lessonIds[0], NOW)).toBe(true);
    expect(isLessonBookmarked(db, base.user.id, lessonIds[0])).toBe(true);
  });

  it("removes the Bookmark when the Lesson is already bookmarked", () => {
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);

    expect(toggleBookmark(db, base.user.id, lessonIds[0], LATER)).toBe(false);
    expect(isLessonBookmarked(db, base.user.id, lessonIds[0])).toBe(false);
  });

  it("never leaves the Student with two Bookmarks on one Lesson", () => {
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);
    toggleBookmark(db, base.user.id, lessonIds[0], LATER);
    toggleBookmark(db, base.user.id, lessonIds[0], LATER);

    expect(listBookmarks(db, base.user.id)).toHaveLength(1);
  });

  it("leaves another Student's Bookmark on the same Lesson alone", () => {
    const other = addStudent("Priya");
    toggleBookmark(db, other.id, lessonIds[0], NOW);

    toggleBookmark(db, base.user.id, lessonIds[0], LATER);

    expect(isLessonBookmarked(db, other.id, lessonIds[0])).toBe(true);
    expect(isLessonBookmarked(db, base.user.id, lessonIds[0])).toBe(true);
  });
});

describe("listing a Student's Bookmarks", () => {
  it("lists them newest first, with the Lesson and Course each belongs to", () => {
    toggleBookmark(db, base.user.id, lessonIds[0], NOW);
    toggleBookmark(db, base.user.id, lessonIds[1], LATER);

    expect(listBookmarks(db, base.user.id)).toMatchObject([
      {
        lessonId: lessonIds[1],
        lessonTitle: "Lesson 2",
        courseTitle: base.course.title,
        courseSlug: base.course.slug,
      },
      { lessonId: lessonIds[0], lessonTitle: "Lesson 1" },
    ]);
  });

  it("shows only the Student's own Bookmarks", () => {
    const other = addStudent("Priya");
    toggleBookmark(db, other.id, lessonIds[0], NOW);
    toggleBookmark(db, base.user.id, lessonIds[1], NOW);

    expect(listBookmarks(db, base.user.id)).toMatchObject([
      { lessonId: lessonIds[1] },
    ]);
  });
});

describe("after a Refund is approved", () => {
  it("keeps the Student's Bookmarks", async () => {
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

    toggleBookmark(db, base.user.id, lessonIds[0], NOW);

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

    expect(isLessonBookmarked(db, base.user.id, lessonIds[0])).toBe(true);
    expect(listBookmarks(db, base.user.id)).toHaveLength(1);
  });
});
