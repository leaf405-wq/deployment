import "./style.css";
import { exams } from "./catalog";
import { questions } from "./data/questions";
import type { GradedAnswer, Attempt } from "./session";
import { clearSeen, formatAnswer, formatDuration, readSeen, rememberSeen, requiredCount, sameAnswer, shuffle, topicStats } from "./session";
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
let confirmReset = false;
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
        <p>先选考试，再做正式模拟、未做过的题或按专题练习。多选题必须正好选满标明的数量。做完可以再刷一遍，也可以清空记录后重新刷题。</p>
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
  const seen = new Set(readSeen(id));
  const unseen = pool.filter((question) => !seen.has(question.id)).length;
  const mockSize = Math.min(40, pool.length);
  const sizes = [10, 20, 40].filter((size) => size < pool.length);
  const randomButtons = [
    ...sizes.map(
      (size) => `<button type="button" data-action="start-random" data-size="${size}">随机 ${size} 题</button>`,
    ),
    `<button type="button" data-action="start-random" data-size="${pool.length}">随机全部 ${pool.length} 题</button>`,
  ].join("");
  const resetPanel = confirmReset
    ? `<div class="confirm">
        <p>将清空这门考试在这台浏览器里的已做记录，并重新打乱全部 ${pool.length} 题。题目本身不会删除。</p>
        <button type="button" data-action="confirm-reset">确认重新刷题</button>
        <button type="button" class="ghost" data-action="cancel-reset">取消</button>
      </div>`
    : `<button type="button" class="ghost" data-action="ask-reset">重新刷题</button>`;

  return `${renderBar(exam.title, exam.name)}
    <main class="wrap narrow">
      <p class="crumb"><button type="button" class="link" data-action="home">所有考试</button> / 选题</p>
      <h1>${escapeHtml(exam.title)} 选题</h1>
      <p class="lead">${escapeHtml(exam.summary)}</p>
      <section class="panel">
        <h2>正式练习</h2>
        <p class="exam-reminder">中文提醒：按正式考试方式判分。单选只能选 1 项。多选必须正好选满题目标明的数量，少选、多选或错选都不得分。提交后不能修改。随机抽题会优先用未做过的题，避免同一轮里重复。</p>
        <p class="meta">这台浏览器已做过 ${seen.size} 题，未做过 ${unseen} 题。进度只保存在本地。</p>
        <div class="button-row">
          <button type="button" data-action="start-mock" data-size="${mockSize}">正式模拟 ${mockSize} 题</button>
          <button type="button" data-action="start-unseen" ${unseen === 0 ? "disabled" : ""}>只刷未做过（${unseen}）</button>
          ${resetPanel}
        </div>
      </section>
      <section class="panel">
        <h2>随机组卷</h2>
        <p class="meta">优先抽取未做过的题。未做过的题不够时，才会混入已做过的题。</p>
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

  const scoringHint = question.type === "single"
    ? "中文提醒：单选题，只能选择 1 项。提交后不能改答案。"
    : `中文提醒：多选题，请正好选择 ${need} 项。少选、多选或错选都不得分，提交后不能改。`;
  return `${renderBar(exam.title, current.paperTitle)}
    <main class="wrap narrow">
      <p class="exam-reminder">${scoringHint}${current.notice ? ` ${escapeHtml(current.notice)}` : ""}</p>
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
        <button type="button" data-action="replay">再刷一遍这套题</button>
        <button type="button" data-action="another">换一套未做过的题</button>
        ${confirmReset
          ? `<div class="confirm">
              <p>将清空这门考试的已做记录，并重新打乱全部题目。</p>
              <button type="button" data-action="confirm-reset">确认重新刷题</button>
              <button type="button" class="ghost" data-action="cancel-reset">取消</button>
            </div>`
          : `<button type="button" class="ghost" data-action="ask-reset">重新刷题</button>`}
        ${wrongs.length > 0 ? `<button type="button" class="ghost" data-action="review-wrongs">只练错题（${wrongs.length}）</button>` : ""}
        <button type="button" class="ghost" data-action="setup">返回选题</button>
        <button type="button" class="ghost" data-action="toggle-review">${showAllReview ? "只看错题" : "复习全部题目"}</button>
      </div>
      <section class="panel">
        <h2>${showAllReview ? "全部题目" : wrongs.length > 0 ? "错题回顾" : "本卷没有错题"}</h2>
        ${reviewList}
      </section>
    </main>`;
}

function drawPreferUnseen(id: ExamId, size: number): { pool: Question[]; notice: string } {
  const all = examQuestions(id);
  const fresh = shuffle(unseenQuestions(id));
  if (fresh.length >= size) return { pool: fresh.slice(0, size), notice: "" };
  if (fresh.length === 0) {
    return {
      pool: shuffle(all).slice(0, size),
      notice: "未做过的题已经用完，本次从全库重新抽取。点重新刷题可清空已做记录。",
    };
  }
  const freshIds = new Set(fresh.map((question) => question.id));
  const rest = shuffle(all.filter((question) => !freshIds.has(question.id)));
  return {
    pool: [...fresh, ...rest].slice(0, size),
    notice: "未做过的题不够这一套，已混入做过的题。",
  };
}

function unseenQuestions(id: ExamId): Question[] {
  const seen = new Set(readSeen(id));
  return examQuestions(id).filter((question) => !seen.has(question.id));
}

function startPaper(id: ExamId, title: string, pool: readonly Question[], notice = ""): void {
  if (pool.length === 0) return;
  examId = id;
  draft = [];
  confirmEnd = false;
  confirmReset = false;
  showAllReview = false;
  const questionIds = shuffle(pool).map((question) => question.id);
  attempt = {
    examId: id,
    paperTitle: title,
    questionIds,
    replayIds: [...questionIds],
    index: 0,
    graded: {},
    startedAt: Date.now(),
    finishedAt: null,
    notice,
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
  rememberSeen(attempt.examId, attempt.questionIds);
  confirmEnd = false;
  confirmReset = false;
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
    window.scrollTo({ top: 0 });
    return;
  }
  if (action === "pick-exam") {
    const id = button.dataset.exam as ExamId | undefined;
    if (!id) return;
    examId = id;
    confirmReset = false;
    screen = "setup";
    render();
    window.scrollTo({ top: 0 });
    return;
  }
  if (action === "ask-reset") {
    confirmReset = true;
    render();
    return;
  }
  if (action === "cancel-reset") {
    confirmReset = false;
    render();
    return;
  }
  if (action === "confirm-reset") {
    const id = examId ?? attempt?.examId;
    if (!id) return;
    clearSeen(id);
    startPaper(id, "重新刷题", examQuestions(id), "已清空这门考试的已做记录，全部题目已重新打乱。");
    return;
  }
  if (action === "start-mock" && examId) {
    const size = Number(button.dataset.size ?? "40");
    const drawn = drawPreferUnseen(examId, size);
    startPaper(examId, `正式模拟 ${drawn.pool.length} 题`, drawn.pool, drawn.notice);
    return;
  }
  if (action === "start-unseen" && examId) {
    startPaper(examId, "未做过的题", unseenQuestions(examId), "这一套只包含还没做过的题。");
    return;
  }
  if (action === "setup" && examId) {
    screen = "setup";
    attempt = null;
    render();
    window.scrollTo({ top: 0 });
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
    const drawn = drawPreferUnseen(examId, size);
    startPaper(examId, `随机 ${drawn.pool.length} 题`, drawn.pool, drawn.notice);
    return;
  }
  if (action === "replay" && attempt) {
    const pool = attempt.replayIds
      .map((id) => byId.get(id))
      .filter((question): question is Question => Boolean(question));
    startPaper(attempt.examId, "再刷一遍", pool, "同一套题已重新打乱，可以再做一遍。");
    return;
  }
  if (action === "another" && attempt) {
    const drawn = drawPreferUnseen(attempt.examId, attempt.replayIds.length);
    startPaper(attempt.examId, `换一套 ${drawn.pool.length} 题`, drawn.pool, drawn.notice);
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
