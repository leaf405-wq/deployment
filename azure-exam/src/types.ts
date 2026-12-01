export type ExamId = "AZ-204" | "AI-900" | "DP-900" | "AZ-305";

export type QuestionType = "single" | "multi";

export interface Choice {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  exam: ExamId;
  type: QuestionType;
  stem: string;
  choices: Choice[];
  answer: string[];
  explanation: string;
  topic: string;
}

export interface ExamInfo {
  id: ExamId;
  title: string;
  name: string;
  summary: string;
  outline: string;
  note: string;
  domains: string[];
}
