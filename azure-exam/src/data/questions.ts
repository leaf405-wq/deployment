import type { Question } from "../types";
import { ai900Questions } from "./ai900";
import { az204MoreQuestions } from "./az204b";
import { az204Questions } from "./az204";
import { dp900Questions } from "./dp900";
import { assertQuestionBank } from "./validate";

export const questions: readonly Question[] = [
  ...az204Questions,
  ...az204MoreQuestions,
  ...ai900Questions,
  ...dp900Questions,
];

assertQuestionBank(questions);
