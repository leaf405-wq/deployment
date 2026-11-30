import "./style.css";
import { exams } from "./catalog";
import { questions } from "./data/questions";
import type { GradedAnswer, Attempt } from "./session";
import { formatAnswer, formatDuration, requiredCount, sameAnswer, shuffle, topicStats } from "./session";
import type { ExamId, Question } from "./types";

const appRoot = document.querySelector<HTMLElement>("#app");
if (!appRoot) throw new Error("找不到 #app");
const root: HTMLElement = appRoot;

const byId = new Map(questions.map((question) => [question.id, question]));

type Screen = "home" | "setup" | "quiz" | "result";

let screen: Screen = "home";
let examId: ExamId | null = null;
let attempt: Attempt | null = null;
let draft: string[] = [];
let confirmEnd = false;
let showAllReview = false;

function examQuestions(id: ExamId): Question[] {
  return questions.filter((question) => question.exam === id);
}

function paperQuestions(current: Attempt): Question[] {
  return current.questionIds.map((id) => {
    const question = byId.get(id);
    if (!question) throw new Error(`缺少题目 ${id}`);
    return question;
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function render(): void {
  if (screen === "home") root.innerHTML = renderHome();
  else if (screen === "setup" && examId) root.innerHTML = renderSetup(examId);
  else if (screen === "quiz" && attempt) root.innerHTML = renderQuiz(attempt);
  else if (screen === "result" && attempt) root.innerHTML = renderResult(attempt);
  else root.innerHTML = renderHome();
  if (screen === "quiz" && attempt) {
    const question = byId.get(attempt.questionIds[attempt.index]);
    if (question && !attempt.graded[question.id]?.submitted) syncDraftFromForm();
  }
}

function renderHome(): string {
  const cards = exams
    .map((exam) => {
      const pool = examQuestions(exam.id);
      const single = pool.filter((question) => question.type === "single").length;
      const multi = pool.length - single;
      const topics = new Set(pool.map((question) => question.topic)).size;
      return `<article class="exam-card">
        <p class="kicker">${escapeHtml(exam.title)}</p>
        <h2>${escapeHtml(exam.name)}</h2>
        <p>${escapeHtml(exam.summary)}</p>
        <ul>${exam.domains.map((domain) => `<li>${escapeHtml(domain)}</li>`).join("")}</ul>
        <p class="meta">${pool.length} 题 · 单选 ${single} · 多选 ${multi} · ${topics} 个专题</p>
        <p class="meta">${escapeHtml(exam.outline)}</p>
        <p class="note">${escapeHtml(exam.note)}</p>
        <button type="button" data-action="pick-exam" data-exam="${exam.id}">进入这门考试</button>
      </article>`;
    })
    .join("");

  return `<header class="topbar">
      <div>
        <p class="brand">Azure 考证刷题</p>
        <p class="tagline">原创模拟题，按公开大纲练习</p>
      </div>
    </header>
    <main class="wrap">
      <section class="hero">
        <h1>选择一门考试</h1>
        <p>先选考试，再按专题练习或随机组卷。提交后立即看到对错和解析，最后给出成绩与错题。多选题会标明应选数量，选项集合必须完全一致才算对。</p>
        <p class="disclaimer">本题库是原创练习题，依据 Microsoft Learn 公开的技能大纲编写，不是认证机构发布的试题，也不包含受版权保护的考试原文。</p>
      </section>
      <section class="exam-grid">${cards}</section>
    </main>`;
}

function renderSetup(id: ExamId): string {
  const exam = exams.find((item) => item.id === id);
  if (!exam) return renderHome();
  const pool = examQuestions(id);
  const topics = new Map<string, number>();
  for (const question of pool) topics.set(question.topic, (topics.get(question.topic) ?? 0) + 1);
  const topicCards = [...topics.entries()]
    .map(
      ([topic, count]) => `<button type="button" class="topic" data-action="start-topic" data-topic="${escapeHtml(topic)}">
        <span>${escapeHtml(topic)}</span>
        <strong>${count} 题</strong>
      </button>`,
    )
    .join("");
  const sizes = [10, 20, 40].filter((size) => size < pool.length);
  const randomButtons = [
    ...sizes.map(
      (size) => `<button type="button" data-action="start-random" data-size="${size}">随机 ${size} 题</button>`,
    ),
    `<button type="button" data-action="start-random" data-size="${pool.length}">随机全部 ${pool.length} 题</button>`,
  ].join("");

  return `${renderBar(exam.title, exam.name)}
    <main class="wrap narrow">
      <p class="crumb"><button type="button" class="link" data-action="home">所有考试</button> / 选题</p>
      <h1>${escapeHtml(exam.title)} 选题</h1>
      <p class="lead">${escapeHtml(exam.summary)} 专题练习会打乱该专题的全部题目。随机组卷从这门考试的题库中抽取。</p>
      <section class="panel">
        <h2>随机组卷</h2>
        <div class="button-row">${randomButtons}</div>
      </section>
      <section class="panel">
        <h2>按专题</h2>
        <div class="topic-grid">${topicCards}</div>
      </section>
    </main>`;
}

function renderBar(title: string, subtitle: string): string {
  return `<header class="topbar">
    <div>
      <p class="brand">Azure 考证刷题</p>
      <p class="tagline">${escapeHtml(title)} · ${escapeHtml(subtitle)}</p>
    </div>
    <button type="button" class="ghost" data-action="home">回考试列表</button>
  </header>`;
}

function renderQuiz(current: Attempt): string {
  const exam = exams.find((item) => item.id === current.examId);
  const question = byId.get(current.questionIds[current.index]);
  if (!exam || !question) return renderHome();
  const graded = current.graded[question.id];
  const locked = Boolean(graded?.submitted);
  const need = requiredCount(question);
  const picked = locked ? graded.selected : draft;
  const typeLabel = question.type === "single" ? "单选题" : `多选题 · 请选择 ${need} 项`;
  const choices = question.choices
    .map((choice) => {
      const checked = picked.includes(choice.id) ? "checked" : "";
      const inputType = question.type === "single" ? "radio" : "checkbox";
      const state = locked ? choiceState(question, choice.id, graded) : "";
      const disabled = locked ? "disabled" : "";
      const missed = locked && question.answer.includes(choice.id) && !picked.includes(choice.id);
      return `<label class="choice ${state}">
        <input type="${inputType}" name="choice" value="${choice.id}" ${checked} ${disabled} />
        <span class="letter">${choice.id}</span>
        <span>${escapeHtml(choice.text)}${missed ? `<em class="tag">应选</em>` : ""}</span>
      </label>`;
    })
    .join("");
  const correctSoFar = Object.values(current.graded).filter((item) => item.correct).length;
  const answered = Object.values(current.graded).filter((item) => item.submitted).length;
  const feedback = locked
    ? `<section class="feedback ${graded.correct ? "good" : "bad"}" role="status">
        <h2>${graded.correct ? "正确" : "不正确"}</h2>
        <p>正确答案：${formatAnswer(question.answer)}。你的选择：${formatAnswer(graded.selected)}。</p>
        <p>${escapeHtml(question.explanation)}</p>
      </section>`
    : "";
  const primary = locked
    ? `<button type="button" data-action="next">${current.index + 1 >= current.questionIds.length ? "查看成绩" : "下一题"}</button>`
    : `<button type="submit" ${picked.length === need ? "" : "disabled"}>提交答案</button>`;
  const endPanel = confirmEnd
    ? `<div class="confirm">
        <p>未提交的题目会计入错题。已经提交的答案会保留。</p>
        <button type="button" data-action="confirm-end">确认结束</button>
        <button type="button" class="ghost" data-action="cancel-end">继续答题</button>
      </div>`
    : `<button type="button" class="ghost" data-action="ask-end">结束练习</button>`;

  return `${renderBar(exam.title, current.paperTitle)}
    <main class="wrap narrow">
      <div class="progress"><span>第 ${current.index + 1} / ${current.questionIds.length} 题</span><span>已提交 ${answered} · 答对 ${correctSoFar}</span></div>
      <div class="bar" aria-hidden="true"><span style="width:${((current.index + (locked ? 1 : 0)) / current.questionIds.length) * 100}%"></span></div>
      <form class="question-card" data-quiz-form>
        <p class="kicker">${escapeHtml(question.topic)} · ${typeLabel} · ${escapeHtml(question.id)}</p>
        <h1>${escapeHtml(question.stem)}</h1>
        <fieldset>
          <legend class="sr">${typeLabel}</legend>
          ${choices}
        </fieldset>
        <p class="picked" data-picked>已选 ${picked.length} / ${need}</p>
        ${feedback}
        <div class="quiz-actions"><div class="button-row">${primary}${endPanel}</div></div>
      </form>
    </main>`;
}

function choiceState(question: Question, choiceId: string, graded: GradedAnswer): string {
  const picked = graded.selected.includes(choiceId);
  const right = question.answer.includes(choiceId);
  if (right && picked) return "is-correct";
  if (!right && picked) return "is-wrong";
  if (right && !picked) return "is-missed";
  return "";
}

function renderResult(current: Attempt): string {
  const exam = exams.find((item) => item.id === current.examId);
  if (!exam || current.finishedAt === null) return renderHome();
  const paper = paperQuestions(current);
  const correct = paper.filter((question) => current.graded[question.id]?.correct).length;
  const percent = Math.round((correct / paper.length) * 100);
  const stats = topicStats(paper, current)
    .map((stat) => {
      const width = stat.total === 0 ? 0 : Math.round((stat.correct / stat.total) * 100);
      return `<li>
        <div class="stat-label"><span>${escapeHtml(stat.topic)}</span><span>${stat.correct}/${stat.total}</span></div>
        <div class="bar"><span style="width:${width}%"></span></div>
      </li>`;
    })
    .join("");
  const wrongs = paper.filter((question) => !current.graded[question.id]?.correct);
  const reviewList = (showAllReview ? paper : wrongs.length > 0 ? wrongs : paper)
    .map((question) => {
      const graded = current.graded[question.id];
      const right = graded?.correct ? "good" : "bad";
      const status = !graded?.submitted ? "未作答" : graded.correct ? "正确" : "不正确";
      return `<article class="review ${right}">
        <p class="kicker">${escapeHtml(question.topic)} · ${question.type === "single" ? "单选" : `多选 ${question.answer.length} 项`} · ${status}</p>
        <h2>${escapeHtml(question.stem)}</h2>
        <p>你的选择：${formatAnswer(graded?.selected ?? [])}</p>
        <p>正确答案：${formatAnswer(question.answer)}</p>
        <ul class="review-choices">${question.choices
          .map((choice) => `<li><strong>${choice.id}.</strong> ${escapeHtml(choice.text)}</li>`)
          .join("")}</ul>
        <p>${escapeHtml(question.explanation)}</p>
      </article>`;
    })
    .join("");

  return `${renderBar(exam.title, "成绩")}
    <main class="wrap narrow">
      <section class="score">
        <p class="kicker">${escapeHtml(current.paperTitle)}</p>
        <h1>${percent}%</h1>
        <p>答对 ${correct} / ${paper.length} 题 · 用时 ${formatDuration(current.startedAt, current.finishedAt)}</p>
        <p class="disclaimer">答对率只描述这一套练习，不能换算成认证考试的缩放分。</p>
      </section>
      <section class="panel">
        <h2>分专题</h2>
        <ul class="stats">${stats}</ul>
      </section>
      <div class="button-row">
        ${wrongs.length > 0 ? `<button type="button" data-action="review-wrongs">只练错题（${wrongs.length}）</button>` : ""}
        <button type="button" class="ghost" data-action="setup">返回选题</button>
        <button type="button" class="ghost" data-action="toggle-review">${showAllReview ? "只看错题" : "复习全部题目"}</button>
      </div>
      <section class="panel">
        <h2>${showAllReview ? "全部题目" : wrongs.length > 0 ? "错题回顾" : "本卷没有错题"}</h2>
        ${reviewList}
      </section>
    </main>`;
}

function startPaper(id: ExamId, title: string, pool: readonly Question[]): void {
  if (pool.length === 0) return;
  examId = id;
  draft = [];
  confirmEnd = false;
  showAllReview = false;
  attempt = {
    examId: id,
    paperTitle: title,
    questionIds: shuffle(pool).map((question) => question.id),
    index: 0,
    graded: {},
    startedAt: Date.now(),
    finishedAt: null,
  };
  screen = "quiz";
  render();
  window.scrollTo({ top: 0 });
}

function finishAttempt(): void {
  if (!attempt) return;
  for (const id of attempt.questionIds) {
    if (!attempt.graded[id]) {
      attempt.graded[id] = { selected: [], correct: false, submitted: false };
    }
  }
  attempt.finishedAt = Date.now();
  confirmEnd = false;
  showAllReview = false;
  screen = "result";
  render();
  window.scrollTo({ top: 0 });
}

function submitCurrent(): void {
  if (!attempt) return;
  const question = byId.get(attempt.questionIds[attempt.index]);
  if (!question || attempt.graded[question.id]?.submitted) return;
  const need = requiredCount(question);
  if (draft.length !== need) return;
  attempt.graded[question.id] = {
    selected: [...draft],
    correct: sameAnswer(draft, question.answer),
    submitted: true,
  };
  render();
}

function syncDraftFromForm(): void {
  draft = [...root.querySelectorAll<HTMLInputElement>("input[name='choice']:checked")].map((input) => input.value);
  const question = attempt ? byId.get(attempt.questionIds[attempt.index]) : undefined;
  if (!question || attempt?.graded[question.id]?.submitted) return;
  const need = requiredCount(question);
  const hint = root.querySelector<HTMLElement>("[data-picked]");
  if (hint) hint.textContent = `已选 ${draft.length} / ${need}`;
  const submit = root.querySelector<HTMLButtonElement>("button[type='submit']");
  if (submit) submit.disabled = draft.length !== need;
  if (question.type === "multi") {
    for (const input of root.querySelectorAll<HTMLInputElement>("input[name='choice']")) {
      input.disabled = draft.length >= need && !input.checked;
    }
  }
}

root.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "choice") return;
  syncDraftFromForm();
});

root.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-quiz-form")) return;
  event.preventDefault();
  syncDraftFromForm();
  submitCurrent();
});

root.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLElement>("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "home") {
    screen = "home";
    examId = null;
    attempt = null;
    render();
    return;
  }
  if (action === "pick-exam") {
    const id = button.dataset.exam as ExamId | undefined;
    if (!id) return;
    examId = id;
    screen = "setup";
    render();
    return;
  }
  if (action === "setup" && examId) {
    screen = "setup";
    attempt = null;
    render();
    return;
  }
  if (action === "start-topic" && examId) {
    const topic = button.dataset.topic ?? "";
    const pool = examQuestions(examId).filter((question) => question.topic === topic);
    startPaper(examId, topic, pool);
    return;
  }
  if (action === "start-random" && examId) {
    const size = Number(button.dataset.size ?? "0");
    const pool = shuffle(examQuestions(examId)).slice(0, size);
    startPaper(examId, `随机 ${pool.length} 题`, pool);
    return;
  }
  if (action === "next") {
    if (!attempt) return;
    if (attempt.index + 1 >= attempt.questionIds.length) {
      finishAttempt();
      return;
    }
    attempt.index += 1;
    draft = [];
    confirmEnd = false;
    render();
    window.scrollTo({ top: 0 });
    return;
  }
  if (action === "ask-end") {
    confirmEnd = true;
    render();
    return;
  }
  if (action === "cancel-end") {
    confirmEnd = false;
    render();
    return;
  }
  if (action === "confirm-end") {
    finishAttempt();
    return;
  }
  if (action === "toggle-review") {
    showAllReview = !showAllReview;
    render();
    return;
  }
  if (action === "review-wrongs" && attempt) {
    const wrongs = paperQuestions(attempt).filter((question) => !attempt?.graded[question.id]?.correct);
    startPaper(attempt.examId, "错题再练", wrongs);
  }
});

render();
