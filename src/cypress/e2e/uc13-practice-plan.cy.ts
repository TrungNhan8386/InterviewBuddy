// UC-13 Get a practice plan (F10). Owner: Tài. SCRUM-289.
// The plan is written by the AI on the server, which a browser stub cannot reach. Until Hưng's
// server-side AI_MOCK (SCRUM-285) exists, the answers that need the AI (create, re-plan) and the saved
// plan that would come from them are stubbed with valid plans (support/tai-helpers.ts → planBody).
// What the server decides without the AI runs for real: no plan yet, a date too far away, and the
// general-plan question for an account without a scored report.
import { noHorizontalOverflow } from "../support/helpers";
import { planBody, planError, vnDate, type PlanBody } from "../support/tai-helpers";

const T = {
  empty: "Bạn chưa có kế hoạch luyện tập",
  dateRequired: "Hãy chọn ngày phỏng vấn.",
  generating: "Đang tạo kế hoạch… việc này có thể mất vài chục giây.",
  tooFar: "Ngày phỏng vấn quá xa",
  generalTitle: "Bạn chưa có báo cáo nào được chấm điểm",
  generalNote: "Bạn chưa có báo cáo nào, nên đây là kế hoạch chung theo vị trí mục tiêu.",
  saveFailed: "Chưa lưu được. Trạng thái nhiệm vụ đã trở về như trước.",
  replanned: "Bạn đã bỏ lỡ một số ngày, nên các việc chưa làm từ hôm nay đã được xếp lại.",
};

const TASK_PATH = /^\/api\/practice-plan\/[^/]+\/tasks\/[^/]+$/;

const markDone = (n: number) => `input[type="checkbox"][aria-label^="Đánh dấu đã xong: Nhiệm vụ ngày ${n}:"]`;

/** Stubs the saved plan (GET) and its re-plan status; returns the state so later answers can change it. */
function stubSavedPlan(body: PlanBody | null, replan: { needed: boolean; reasons: string[] } = { needed: false, reasons: [] }) {
  const state = { body };
  cy.intercept({ method: "GET", pathname: "/api/practice-plan" }, (req) => {
    req.reply(state.body ? { statusCode: 200, body: state.body } : { statusCode: 200, body: { plan: null } });
  }).as("readPlan");
  cy.intercept({ method: "GET", pathname: "/api/practice-plan/status" }, (req) => {
    req.reply({ statusCode: 200, body: { plan: state.body?.plan ?? null, replan: { ...replan, missed: [], pendingDates: [] } } });
  }).as("status");
  return state;
}

describe("UC-13 Get a practice plan", () => {
  beforeEach(() => {
    cy.resetData(["base", "empty"]);
  });

  it("UC-13-S1 [F10]: without a plan the page explains what to do, and asks for the interview date first", () => {
    cy.loginAs("base");
    cy.intercept({ method: "POST", pathname: "/api/practice-plan" }).as("generate");
    cy.visit("/practice-plan");
    cy.contains("h2", T.empty, { timeout: 30000 }).should("be.visible");
    cy.get("#interview-date").should("have.attr", "min", vnDate(0));
    cy.contains("button", "Tạo kế hoạch").click();
    cy.contains('[role="alert"]', T.dateRequired).should("be.visible");
    cy.get("@generate.all").should("have.length", 0);
  });

  it("UC-13-S2 [F10]: an interview date more than 30 days away is refused by the server without calling the AI", () => {
    cy.loginAs("base");
    cy.intercept({ method: "POST", pathname: "/api/practice-plan" }).as("generate");
    cy.visit("/practice-plan");
    cy.contains("h2", T.empty, { timeout: 30000 }).should("be.visible");
    cy.get("#interview-date").type(vnDate(45));
    cy.contains("button", "Tạo kế hoạch").click();
    cy.wait("@generate").its("response.body.error.code").should("eq", "PLAN_HORIZON_EXCEEDED");
    cy.contains('[role="alert"]', T.tooFar).should("be.visible");
    cy.contains("Kế hoạch hỗ trợ tối đa 30 ngày, tính cả hôm nay.").should("be.visible");
  });

  it("UC-13-S3 [F10]: a new plan has one task per day up to the interview, starting today, aimed at the weak criteria", () => {
    cy.loginAs("base");
    const saved = stubSavedPlan(null);
    const created = planBody({ days: 3 });
    cy.intercept({ method: "POST", pathname: "/api/practice-plan" }, (req) => {
      saved.body = created;
      req.reply({ statusCode: 201, body: created, delay: 800 });
    }).as("generate");
    cy.visit("/practice-plan");
    cy.contains("h2", T.empty, { timeout: 30000 }).should("be.visible");
    cy.get("#interview-date").type(vnDate(2));
    cy.contains("button", "Tạo kế hoạch").click();
    cy.contains(T.generating).should("be.visible");
    cy.wait("@generate").its("request.body").should("deep.include", { interviewDate: vnDate(2), language: "vi" });
    cy.get('ol[aria-label="Kế hoạch luyện tập"] > li').should("have.length", 3);
    cy.get('li[aria-current="date"]').should("contain", "Hôm nay").and("contain", "Nhiệm vụ ngày 1");
    cy.contains("Tập trung vào:").parent().should("contain", "Tự tin").and("contain", "Nội dung");
    cy.contains("Đã xong 0/3 nhiệm vụ").should("be.visible");
    cy.contains("Frontend Intern · phỏng vấn ngày").should("contain", "còn 2 ngày");
  });

  it("UC-13-S4 [F10]: without a scored report the server asks to confirm a general plan for the target position", () => {
    cy.loginAs("empty");
    cy.intercept({ method: "POST", pathname: "/api/practice-plan" }, (req) => {
      if (req.body.acceptGeneralPlan) {
        req.reply({ statusCode: 201, body: planBody({ days: 2, general: true, targetPosition: req.body.targetPosition }) });
      } else {
        req.continue(); // the real server answers GENERAL_PLAN_CONFIRMATION before any AI call
      }
    }).as("generate");
    cy.visit("/practice-plan");
    cy.contains("h2", T.empty, { timeout: 30000 }).should("be.visible");
    cy.get("#interview-date").type(vnDate(1));
    cy.contains("button", "Tạo kế hoạch").click();
    cy.wait("@generate").its("response.body.error.code").should("eq", "GENERAL_PLAN_CONFIRMATION");
    cy.get('[role="alertdialog"]').within(() => {
      cy.contains("h2", T.generalTitle).should("be.visible");
      cy.contains("button", "Tạo kế hoạch chung").click();
      cy.contains('[role="alert"]', "Hãy nhập vị trí mục tiêu.").should("be.visible");
      cy.get("#target-position").type("Data Analyst Intern");
      cy.contains("button", "Tạo kế hoạch chung").click();
    });
    cy.wait("@generate").its("request.body").should("deep.include", { acceptGeneralPlan: true, targetPosition: "Data Analyst Intern" });
    cy.contains('[role="note"]', T.generalNote).should("be.visible");
    cy.contains("Data Analyst Intern · phỏng vấn ngày").should("be.visible");
  });

  it("UC-13-S5 [F10]: ticking a task saves it, updates the progress and it is still ticked after reloading", () => {
    cy.loginAs("base");
    const saved = stubSavedPlan(planBody({ days: 3 }));
    cy.intercept({ method: "PATCH", pathname: TASK_PATH }, (req) => {
      const done = planBody({ days: 3, done: [0] });
      saved.body = done;
      req.reply({ statusCode: 200, body: done });
    }).as("toggle");
    cy.visit("/practice-plan");
    cy.get(markDone(1), { timeout: 30000 }).should("not.be.checked").check();
    cy.wait("@toggle").then(({ request }) => {
      expect(request.body).to.deep.eq({ completed: true });
      expect(request.url).to.include(`/api/practice-plan/00000000-0000-4000-8000-00000000b001/tasks/${vnDate(0)}`);
    });
    cy.contains("Đã xong 1/3 nhiệm vụ").should("be.visible");
    cy.get('[role="progressbar"]').should("have.attr", "aria-valuenow", "33");
    cy.reload();
    cy.get(markDone(1), { timeout: 30000 }).should("be.checked");
    cy.contains("Đã xong 1/3 nhiệm vụ").should("be.visible");
  });

  it("UC-13-S6 [F10]: when saving a task fails, the tick goes back and the page says it was not saved", () => {
    cy.loginAs("base");
    stubSavedPlan(planBody({ days: 3 }));
    cy.intercept({ method: "PATCH", pathname: TASK_PATH }, { statusCode: 400, body: planError("BAD_INPUT") }).as("toggle");
    cy.visit("/practice-plan");
    cy.get(markDone(2), { timeout: 30000 }).check();
    cy.wait("@toggle");
    cy.contains('[role="alert"]', T.saveFailed).should("be.visible");
    cy.get(markDone(2)).should("not.be.checked");
    cy.contains("Đã xong 0/3 nhiệm vụ").should("be.visible");
  });

  it("UC-13-S7 [F10]: after missed days the plan is re-planned once on entry, keeping what was done", () => {
    cy.loginAs("base");
    // Saved plan started 2 days ago: day 1 done, day 2 missed.
    stubSavedPlan(planBody({ days: 5, startOffset: -2, done: [0] }), { needed: true, reasons: ["missed_days"] });
    cy.intercept({ method: "POST", pathname: "/api/practice-plan/replan" }, {
      statusCode: 200,
      body: { ...planBody({ days: 3 }), changes: ["missed_days"] },
      delay: 500,
    }).as("replan");
    cy.visit("/practice-plan");
    cy.contains("Đang cập nhật kế hoạch theo tiến độ của bạn").should("be.visible");
    cy.wait("@replan");
    cy.contains('[role="status"]', T.replanned).should("be.visible");
    cy.get('ol[aria-label="Kế hoạch luyện tập"] > li').should("have.length", 3);
    cy.get('li[aria-current="date"]').should("contain", "Nhiệm vụ ngày 1");
    cy.wait(1000);
    cy.get("@replan.all").should("have.length", 1);
  });

  it("UC-13-S8 [F10]: when the AI is unavailable an error is shown and the current plan is kept", () => {
    cy.loginAs("base");
    stubSavedPlan(planBody({ days: 3 }));
    cy.intercept({ method: "POST", pathname: "/api/practice-plan" }, { statusCode: 503, body: planError("AI_UNAVAILABLE") }).as("generate");
    cy.visit("/practice-plan");
    cy.get(markDone(1), { timeout: 30000 }).should("exist");
    cy.get("#interview-date").type(vnDate(5));
    cy.contains("button", "Tạo kế hoạch").click();
    cy.wait("@generate");
    cy.contains('[role="alert"]', "Chưa tạo được kế hoạch").should("contain", "Dịch vụ AI chưa sẵn sàng. Kế hoạch cũ vẫn được giữ");
    cy.get('ol[aria-label="Kế hoạch luyện tập"] > li').should("have.length", 3);
  });

  it("UC-13-S9 [F10]: the practice plan fits a 360 px phone screen", () => {
    cy.loginAs("base");
    stubSavedPlan(planBody({ days: 3 }));
    cy.viewport(360, 740);
    cy.visit("/practice-plan");
    cy.get(markDone(1), { timeout: 30000 }).should("exist");
    noHorizontalOverflow();
  });
});
