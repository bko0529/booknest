import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

// 문의 유형 (FR-CS-02). 자주 묻는 질문도 같은 유형으로 나눈다.
export const SUPPORT_CATEGORIES = ["ORDER", "RETURN", "BUYBACK", "MEMBER_TRADE", "ACCOUNT", "ETC"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export type FaqInput = { category: SupportCategory; question: string; answer: string };
export type Faq = FaqInput & { id: number };

export async function findFaqs(): Promise<Faq[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, category, question, answer FROM faqs ORDER BY FIELD(category, ?), id",
    [SUPPORT_CATEGORIES],
  );
  return rows as Faq[];
}

export async function insertFaq({ category, question, answer }: FaqInput): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>("INSERT INTO faqs (category, question, answer) VALUES (?, ?, ?)", [
    category,
    question,
    answer,
  ]);
  return result.insertId;
}

export async function updateFaq(id: number, { category, question, answer }: FaqInput): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE faqs SET category = ?, question = ?, answer = ? WHERE id = ?",
    [category, question, answer, id],
  );
  return result.affectedRows === 1;
}

export async function deleteFaq(id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>("DELETE FROM faqs WHERE id = ?", [id]);
  return result.affectedRows === 1;
}
