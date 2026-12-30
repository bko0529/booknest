import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId, integer } from "../books/books.schema.ts";
import { addNote, editNote, removeNote } from "./reading-notes.service.ts";

const idError = "독서 기록 번호를 확인해 주세요.";
const noteId = z.coerce.number(idError).int(idError).positive(idError);
// 비워 두면 null로 저장한다.
const optionalText = (label: string, max: number) =>
  z
    .string(`${label} 확인해 주세요.`)
    .trim()
    .max(max, `${label} ${max}자까지 입력할 수 있습니다.`)
    .nullable()
    .transform((value) => value || null);
const noteSchema = z.object(
  {
    sentence: optionalText("문장을", 200),
    page: integer("쪽수를", 1, 99_999).nullable(),
    thought: optionalText("감상을", 500),
  },
  "문장이나 감상을 입력해 주세요.",
);

export const postNote: RequestHandler = async (req, res) => {
  const id = validate(bookId, req.params.bookId);
  res.status(201).json(await addNote(res.locals.user.id, id, validate(noteSchema, req.body)));
};

export const putNote: RequestHandler = async (req, res) => {
  await editNote(res.locals.user.id, validate(noteId, req.params.id), validate(noteSchema, req.body));
  res.status(204).end();
};

export const deleteNoteById: RequestHandler = async (req, res) => {
  await removeNote(res.locals.user.id, validate(noteId, req.params.id));
  res.status(204).end();
};
