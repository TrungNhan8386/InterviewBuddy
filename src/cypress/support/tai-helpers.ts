// Helpers for Tài's system tests (SCRUM-289): fake speech recognition (UC-07), dates in Vietnam time,
// Practice Plan payloads (UC-13) and PDF text (UC-14). Owner: Tài.

/** Today and later days as YYYY-MM-DD in Vietnam time (UTC+7), like the app. */
export function vnDate(daysFromToday = 0) {
  return new Date(Date.now() + 7 * 3_600_000 + daysFromToday * 86_400_000).toISOString().slice(0, 10);
}

/** DD/MM/YYYY, as the pages show a date. */
export const dmy = (iso: string) => iso.split("-").reverse().join("/");

// ---------------------------------------------------------------- UC-07: fake Web Speech API

type FakeResult = { isFinal: boolean; length: number; 0: { transcript: string } };

export type SpeechControl = {
  /** Number of times the microphone was started. */
  started: number;
  /** Language asked for by the page (vi-VN / en-US). */
  lang: string;
  listening: boolean;
  /** The recognizer "hears" text. */
  say(text: string, isFinal?: boolean): void;
  /** The recognizer reports an error (not-allowed, network, …) and stops. */
  fail(code: string): void;
};

/**
 * Replaces SpeechRecognition / webkitSpeechRecognition before the page loads, so UC-07 can be tested
 * without a microphone. The test drives it through window.__speech (see SpeechControl).
 * Pass supported=false to simulate a browser without speech recognition (Firefox).
 */
export function fakeSpeech(supported = true) {
  return (win: Window) => {
    const w = win as unknown as Record<string, unknown>;
    if (!supported) {
      // The page checks the constructors; removing them makes the browser look like Firefox.
      Object.defineProperty(win, "SpeechRecognition", { value: undefined, configurable: true });
      Object.defineProperty(win, "webkitSpeechRecognition", { value: undefined, configurable: true });
      return;
    }
    // The recognizer that is listening now (a Set, so no variable aliases `this`).
    const active = new Set<FakeRecognition>();
    const current = () => active.values().next().value ?? null;
    const control: SpeechControl = {
      started: 0,
      lang: "",
      get listening() {
        return current() !== null;
      },
      say(text, isFinal = true) {
        current()?.hear(text, isFinal);
      },
      fail(code) {
        const rec = current();
        if (!rec) return;
        rec.onerror?.({ error: code });
        rec.finish();
      },
    };
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((event: { resultIndex: number; results: FakeResult[] }) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      onaudiostart: (() => void) | null = null;
      private results: FakeResult[] = [];
      start() {
        active.clear();
        active.add(this);
        control.started += 1;
        control.lang = this.lang;
        win.setTimeout(() => this.onaudiostart?.(), 0);
      }
      stop() {
        win.setTimeout(() => this.finish(), 0);
      }
      abort() {
        this.finish();
      }
      hear(text: string, isFinal: boolean) {
        // An interim result is replaced by the next result; a final one stays.
        const last = this.results[this.results.length - 1];
        if (last && !last.isFinal) this.results.pop();
        this.results.push({ isFinal, length: 1, 0: { transcript: text } });
        this.onresult?.({ resultIndex: this.results.length - 1, results: this.results });
      }
      finish() {
        if (!active.has(this)) return;
        active.delete(this);
        this.onend?.();
      }
    }
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
    w.__speech = control;
  };
}

/** The fake recognizer of the page under test. */
export const speech = () => cy.window().its("__speech") as unknown as Cypress.Chainable<SpeechControl>;

// ---------------------------------------------------------------- UC-13: Practice Plan payloads

type Criterion = "content" | "star" | "clarity" | "confidence";

export type PlanTask = { date: string; criterion: Criterion; task: string; rationale: string; completed: boolean };

/**
 * A saved plan in the shape of GET/POST /api/practice-plan (docs/api/PRACTICE_PLAN_API_v1.md) that passes the
 * page's calendar checks: one task per day from today to the interview date.
 */
export function planBody(opts: { days?: number; general?: boolean; done?: number[]; id?: string; targetPosition?: string; startOffset?: number } = {}) {
  const days = opts.days ?? 3;
  const start = opts.startOffset ?? 0;
  const dates = Array.from({ length: days }, (_, i) => vnDate(start + i));
  const general = opts.general ?? false;
  const weakCriteria: Criterion[] = general ? [] : ["confidence", "content"];
  const tasks: PlanTask[] = dates.map((date, i) => ({
    date,
    criterion: general ? "clarity" : weakCriteria[i % weakCriteria.length],
    task: `Nhiệm vụ ngày ${i + 1}: luyện trả lời một câu hỏi React trong 2 phút.`,
    rationale: `Lý do ngày ${i + 1}: cải thiện tiêu chí còn yếu trong báo cáo gần nhất.`,
    completed: (opts.done ?? []).includes(i),
  }));
  return {
    plan: {
      id: opts.id ?? "00000000-0000-4000-8000-00000000b001",
      createdAt: new Date().toISOString(),
      interviewDate: dates[dates.length - 1],
      language: "vi",
      dates,
      remainingDays: days,
      targetPosition: opts.targetPosition ?? "Frontend Intern",
      weakCriteria,
      general,
      sourceSessionId: general ? null : "00000000-0000-4000-8000-0000000c0101",
      tasks,
    },
    alreadySaved: false,
  };
}

export type PlanBody = ReturnType<typeof planBody>;

/** Error body of the planning API. */
export const planError = (code: string) => ({ error: { code, message: `Stubbed ${code}` } });

// ---------------------------------------------------------------- UC-14: PDF

/** Text of a PDF given as a base64 string (read in Node with pdf-parse, task "pdf:text"). */
export const pdfText = (base64: string) => cy.task<string>("pdf:text", base64, { log: false, timeout: 60000 });
