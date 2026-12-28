import { AppError } from "../../middlewares/error.ts";
import { deleteFaq, type Faq, type FaqInput, findFaqs, insertFaq, updateFaq } from "./faqs.repository.ts";

const notFound = () => new AppError(404, "FAQ_NOT_FOUND", "자주 묻는 질문을 찾을 수 없습니다.");

export const listFaqs = async (): Promise<{ faqs: Faq[] }> => ({ faqs: await findFaqs() });

export const addFaq = async (input: FaqInput): Promise<{ id: number }> => ({ id: await insertFaq(input) });

export async function editFaq(id: number, input: FaqInput): Promise<void> {
  if (!(await updateFaq(id, input))) throw notFound();
}

export async function removeFaq(id: number): Promise<void> {
  if (!(await deleteFaq(id))) throw notFound();
}
