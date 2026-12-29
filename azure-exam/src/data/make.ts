import type { ExamId, Question, QuestionType } from "../types";

export function q(
  exam: ExamId,
  id: string,
  type: QuestionType,
  topic: string,
  stem: string,
  choices: readonly (readonly [string, string])[],
  answer: readonly string[],
  explanation: string,
): Question {
  return {
    id,
    exam,
    type,
    topic,
    stem: stem.trim(),
    choices: choices.map(([choiceId, text]) => ({ id: choiceId, text: text.trim() })),
    answer: [...answer],
    explanation: explanation.trim(),
  };
}
