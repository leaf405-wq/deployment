import type { Question } from "../types";
import { ai900MoreQuestions } from "./ai900b";
import { ai900Questions } from "./ai900";
import { az204ExtraQuestions } from "./az204c";
import { az204MoreQuestions } from "./az204b";
import { az204Questions } from "./az204";
import { az305MoreQuestions } from "./az305b";
import { az305Questions } from "./az305";
import { dp900MoreQuestions } from "./dp900b";
import { dp900Questions } from "./dp900";
import { assertQuestionBank } from "./validate";

export const questions: readonly Question[] = [
  ...az204Questions,
  ...az204MoreQuestions,
  ...az204ExtraQuestions,
  ...ai900Questions,
  ...ai900MoreQuestions,
  ...dp900Questions,
  ...dp900MoreQuestions,
  ...az305Questions,
  ...az305MoreQuestions,
];

assertQuestionBank(questions);
