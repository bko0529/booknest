import { AppError } from "../../middlewares/error.ts";
import { notOnShelf } from "./bookshelf.service.ts";
import { deleteNote, insertNote, type NoteInput, updateNote } from "./reading-notes.repository.ts";

const noteNotFound = () => new AppError(404, "NOTE_NOT_FOUND", "독서 기록을 찾을 수 없습니다.");

function checkContent({ sentence, page, thought }: NoteInput): void {
  if (!sentence && !thought) throw new AppError(400, "NOTE_EMPTY", "문장이나 감상을 입력해 주세요.");
  if (page !== null && !sentence) throw new AppError(400, "SENTENCE_REQUIRED", "쪽수는 문장과 함께 입력해 주세요.");
}

export async function addNote(userId: number, bookId: number, note: NoteInput): Promise<{ id: number }> {
  checkContent(note);
  const id = await insertNote(userId, bookId, note);
  if (id === null) throw notOnShelf();
  return { id };
}

export async function editNote(userId: number, id: number, note: NoteInput): Promise<void> {
  checkContent(note);
  if (!(await updateNote(userId, id, note))) throw noteNotFound();
}

export async function removeNote(userId: number, id: number): Promise<void> {
  if (!(await deleteNote(userId, id))) throw noteNotFound();
}
