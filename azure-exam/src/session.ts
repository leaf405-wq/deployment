import type { ExamId, Question } from "./types";

const seenKey = (examId: ExamId) => `azure-exam-seen-v1:${examId}`;

export function readSeen(examId: ExamId): string[] {
  try {
    const raw = localStorage.getItem(seenKey(examId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function rememberSeen(examId: ExamId, ids: readonly string[]): void {
  const merged = new Set([...readSeen(examId), ...ids]);
  localStorage.setItem(seenKey(examId), JSON.stringify([...merged]));
}

export function clearSeen(examId: ExamId): void {
  localStorage.removeItem(seenKey(examId));
}

export interface GradedAnswer {
  selected: string[];
  correct: boolean;
  submitted: boolean;
}

export interface Attempt {
  examId: ExamId;
  paperTitle: string;
  questionIds: string[];
  index: number;
  graded: Record<string, GradedAnswer>;
  startedAt: number;
  finishedAt: number | null;
  replayIds: string[];
  notice: string;
}

export function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swap];
    copy[swap] = current;
  }
  return copy;
}

export function sameAnswer(selected: readonly string[], answer: readonly string[]): boolean {
  if (selected.length !== answer.length) return false;
  const left = [...selected].sort();
  const right = [...answer].sort();
  return left.every((value, index) => value === right[index]);
}

export function formatDuration(startedAt: number, finishedAt: number): string {
  const totalSeconds = Math.max(0, Math.round((finishedAt - startedAt) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} 秒`;
  return `${minutes} 分 ${seconds} 秒`;
}

export function formatAnswer(ids: readonly string[]): string {
  if (ids.length === 0) return "未作答";
  return [...ids].sort().join("、");
}

export function requiredCount(question: Question): number {
  return question.type === "single" ? 1 : question.answer.length;
}

export function topicStats(questions: readonly Question[], attempt: Attempt): { topic: string; correct: number; total: number }[] {
  const buckets = new Map<string, { correct: number; total: number }>();
  for (const question of questions) {
    const bucket = buckets.get(question.topic) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (attempt.graded[question.id]?.correct) bucket.correct += 1;
    buckets.set(question.topic, bucket);
  }
  return [...buckets.entries()].map(([topic, stats]) => ({ topic, ...stats }));
}
