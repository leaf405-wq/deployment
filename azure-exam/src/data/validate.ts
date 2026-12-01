import type { ExamId, Question } from "../types";

const exams: ExamId[] = ["AZ-204", "AI-900", "DP-900", "AZ-305"];
const banned = ["官方真题", "真题原文", "泄露原题", "考试原题"];

export function assertQuestionBank(questions: readonly Question[]): void {
  const errors: string[] = [];
  const ids = new Set<string>();

  if (questions.length < 400) {
    errors.push(`题量 ${questions.length} 不足 400`);
  }
  const stems = new Set<string>();

  for (const exam of exams) {
    const own = questions.filter((item) => item.exam === exam);
    if (own.length < 80) {
      errors.push(`${exam} 只有 ${own.length} 题，不足 80`);
    }
    const singles = own.filter((item) => item.type === "single").length;
    const multis = own.filter((item) => item.type === "multi").length;
    if (singles < 1 || multis < 1) {
      errors.push(`${exam} 需要同时包含单选和多选`);
    }
    const topics = new Set(own.map((item) => item.topic));
    if (topics.size < 4) {
      errors.push(`${exam} 专题过少`);
    }
  }

  for (const item of questions) {
    const where = item.id || "(无 id)";
    if (ids.has(item.id)) errors.push(`重复 id：${item.id}`);
    ids.add(item.id);
    if (!exams.includes(item.exam)) errors.push(`${where} 考试标识无效`);
    if (!item.id.startsWith(item.exam.toLowerCase().replace("-", ""))) {
      errors.push(`${where} 的 id 前缀与考试不一致`);
    }
    if (item.type !== "single" && item.type !== "multi") {
      errors.push(`${where} 题型无效`);
    }
    const stemKey = item.stem.replace(/\s+/g, "");
    if (stems.has(stemKey)) errors.push(`${where} 题干与其他题目重复`);
    stems.add(stemKey);
    if (item.stem.trim().length < 30) errors.push(`${where} 题干过短`);
    if (item.explanation.trim().length < 40) errors.push(`${where} 解析过短`);
    if (item.topic.trim().length < 2) errors.push(`${where} 缺少专题`);
    if (item.choices.length < 4 || item.choices.length > 6) {
      errors.push(`${where} 选项数量应为 4 到 6`);
    }
    const choiceIds = item.choices.map((choice) => choice.id);
    if (new Set(choiceIds).size !== choiceIds.length) {
      errors.push(`${where} 选项 id 重复`);
    }
    const texts = item.choices.map((choice) => choice.text.trim());
    if (texts.some((text) => text.length < 2)) errors.push(`${where} 存在空选项`);
    if (new Set(texts).size !== texts.length) errors.push(`${where} 选项文本重复`);
    if (item.type === "single" && item.answer.length !== 1) {
      errors.push(`${where} 单选答案必须只有 1 个`);
    }
    if (item.type === "multi" && (item.answer.length < 2 || item.answer.length >= item.choices.length)) {
      errors.push(`${where} 多选答案数量不合法`);
    }
    if (item.answer.some((id) => !choiceIds.includes(id))) {
      errors.push(`${where} 答案不在选项中`);
    }
    if (new Set(item.answer).size !== item.answer.length) {
      errors.push(`${where} 答案重复`);
    }
    const blob = `${item.stem}\n${item.explanation}\n${texts.join("\n")}`;
    for (const phrase of banned) {
      if (blob.includes(phrase)) errors.push(`${where} 含有禁用表述：${phrase}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`题库校验失败（${errors.length}）\n${errors.slice(0, 40).join("\n")}`);
  }
}
