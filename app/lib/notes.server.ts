import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { courses, lessons, modules, notes } from "~/db/schema";
import { MAX_NOTE_LENGTH } from "~/lib/notes";

// ─── Notes ───
// A Student's own writing about a Lesson, private to the Student who wrote it.
// One per Student per Lesson, enforced by a unique index. A Note is plain text
// and is never passed through the Markdown renderer. See GLOSSARY.md.
//
// Nothing outside the owning Student's own Lesson page and Saved page may read
// a Note body: not an Instructor, not a Platform Admin.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

export type Db = BetterSQLite3Database<typeof schema>;

export type Note = typeof notes.$inferSelect;

/** A saved row, with the Lesson and Course it belongs to. */
export type SavedNote = {
  id: number;
  body: string;
  updatedAt: string;
  lessonId: number;
  lessonTitle: string;
  courseTitle: string;
  courseSlug: string;
};

export type SaveNoteResult = { ok: true; note: Note } | { ok: false; error: string };

/** The Student's Note on the Lesson, if they have written one. */
export function getNote(db: Db, userId: number, lessonId: number) {
  return db
    .select()
    .from(notes)
    .where(and(eq(notes.userId, userId), eq(notes.lessonId, lessonId)))
    .get();
}

/**
 * Writes the Student's Note on the Lesson: the body is trimmed, and a body
 * over the cap is refused rather than truncated. Saving again replaces the
 * body and moves `updatedAt` on, leaving `createdAt` where it was.
 *
 * The upsert leans on the unique index rather than a read-then-write, so two
 * requests racing cannot leave the Student with two Notes.
 */
export function saveNote(
  db: Db,
  userId: number,
  lessonId: number,
  body: string,
  now: Date
): SaveNoteResult {
  const trimmed = body.trim();

  if (trimmed.length === 0) {
    return { ok: false, error: "Write something before saving." };
  }
  if (trimmed.length > MAX_NOTE_LENGTH) {
    return {
      ok: false,
      error: `A note must be ${MAX_NOTE_LENGTH.toLocaleString("en-GB")} characters or fewer.`,
    };
  }

  const timestamp = now.toISOString();

  const note = db
    .insert(notes)
    .values({
      userId,
      lessonId,
      body: trimmed,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: [notes.userId, notes.lessonId],
      set: { body: trimmed, updatedAt: timestamp },
    })
    .returning()
    .get();

  return { ok: true, note };
}

/** Every Note the Student has written, last edited first. */
export function listNotes(db: Db, userId: number): SavedNote[] {
  return db
    .select({
      id: notes.id,
      body: notes.body,
      updatedAt: notes.updatedAt,
      lessonId: lessons.id,
      lessonTitle: lessons.title,
      courseTitle: courses.title,
      courseSlug: courses.slug,
    })
    .from(notes)
    .innerJoin(lessons, eq(notes.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(notes.userId, userId))
    .orderBy(desc(notes.updatedAt), desc(notes.id))
    .all();
}
