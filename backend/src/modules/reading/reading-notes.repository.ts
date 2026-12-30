import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

// 마음에 든 문장과 감상. 둘 중 하나는 꼭 있고, 쪽수는 문장이 있을 때만 있다.
export type NoteInput = { sentence: string | null; page: number | null; thought: string | null };
export type Note = NoteInput & { id: number; createdAt: Date };

// 최근에 쓴 순서
export async function findNotes(userId: number, bookId: number): Promise<Note[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, sentence, page, thought, created_at AS createdAt FROM reading_notes
      WHERE user_id = ? AND book_id = ? ORDER BY id DESC`,
    [userId, bookId],
  );
  return rows as Note[];
}

// 내 책장에 없는 도서이면 저장하지 않고 null을 돌려준다.
export async function insertNote(userId: number, bookId: number, note: NoteInput): Promise<number | null> {
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO reading_notes (user_id, book_id, sentence, page, thought)
     SELECT user_id, book_id, ?, ?, ? FROM bookshelf_items WHERE user_id = ? AND book_id = ?`,
    [note.sentence, note.page, note.thought, userId, bookId],
  );
  return result.affectedRows === 1 ? result.insertId : null;
}

export async function updateNote(userId: number, id: number, note: NoteInput): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE reading_notes SET sentence = ?, page = ?, thought = ? WHERE id = ? AND user_id = ?",
    [note.sentence, note.page, note.thought, id, userId],
  );
  return result.affectedRows === 1;
}

export async function deleteNote(userId: number, id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>("DELETE FROM reading_notes WHERE id = ? AND user_id = ?", [id, userId]);
  return result.affectedRows === 1;
}
