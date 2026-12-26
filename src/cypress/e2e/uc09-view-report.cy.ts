// UC-09 View interview report (F7). Owner: Tài. SCRUM-289.
// Real data: qa.base has a finished technical interview in Vietnamese (2 scored answers, overall 6.2)
// and a finished behavioral interview in English. The report is read from the real API; only the
// server-error case is stubbed.
import { failRoute, noHorizontalOverflow, qa } from "../support/helpers";

describe("UC-09 View interview report", () => {
  let ids: Record<string, string>;
  let text: Record<string, string | string[]>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
      text = data.text;
    });
  });

  beforeEach(() => {
    cy.resetData(["base"]);
  });

  const openReport = (sessionId: string, title = "Báo cáo kết quả phỏng vấn") => {
    cy.visit(`/reports/${sessionId}`);
    cy.contains("h1", title, { timeout: 30000 }).should("be.visible");
  };

  it("UC-09-S1 [F7]: the overview shows the overall score, interview type, duration and answered questions", () => {
    cy.loginAs("base");
    openReport(ids.techSession);
    cy.get('section[aria-label="Điểm tổng"]').within(() => {
      cy.contains("Điểm tổng").should("be.visible");
      cy.contains("6.2").should("be.visible");
      cy.contains("/ 10").should("be.visible");
      cy.contains("Phỏng vấn kỹ thuật").should("be.visible");
      cy.contains("trên 15 phút").should("be.visible");
      cy.contains("Câu đã trả lời").should("be.visible");
    });
    cy.contains("Frontend Intern").should("be.visible");
  });

  it("UC-09-S2 [F7]: scores by criterion leave out STAR for a technical interview and explain why", () => {
    cy.loginAs("base");
    openReport(ids.techSession);
    cy.contains("h2", "Điểm theo tiêu chí").should("be.visible");
    for (const label of ["Nội dung", "Rõ ràng", "Tự tin"]) cy.get(`[aria-label="${label}"]`).should("exist");
    cy.get('[aria-label="Cấu trúc STAR"]').should("not.exist");
    cy.contains("Cấu trúc STAR chỉ chấm cho phỏng vấn hành vi, nên không có ở buổi này.").should("be.visible");
    cy.contains("Điểm Tự tin được ước lượng từ câu chữ của bạn, không đo từ giọng nói.").should("be.visible");
  });

  it("UC-09-S3 [F7]: the summary lists strengths and areas to improve, and the speaking indicators explain typed answers", () => {
    cy.loginAs("base");
    openReport(ids.techSession);
    cy.contains("h2", "Nhận xét chung").should("be.visible");
    cy.contains("Bạn nắm vững kiến thức React cơ bản.").should("be.visible");
    cy.contains("Giải thích khái niệm React rõ ràng").should("be.visible");
    cy.contains("Thêm ví dụ kiểm thử cụ thể").should("be.visible");
    cy.contains("h2", "Chỉ số khi nói").should("be.visible");
    cy.contains("Không có: các câu đều được gõ. Trả lời bằng giọng nói để đo tốc độ nói.").should("be.visible");
    cy.contains("Điểm và nhận xét do AI tạo, chỉ để luyện tập và có thể sai.").should("be.visible");
  });

  it("UC-09-S4 [F7]: the timeline lists every question and an answered one opens its saved feedback", () => {
    cy.loginAs("base");
    openReport(ids.techSession);
    cy.contains("h2", "Diễn biến buổi phỏng vấn").should("be.visible");
    cy.contains(String(text.techQ1)).should("be.visible");
    cy.contains(String(text.techQ2)).should("be.visible");
    cy.get(`a[aria-label="Xem nhận xét câu 1: ${text.techQ1}"]`).click();
    cy.location("pathname").should("eq", `/reports/${ids.techSession}/answers/${ids.techA1}`);
    cy.contains("Quay lại báo cáo").click();
    cy.location("pathname").should("eq", `/reports/${ids.techSession}`);
    cy.contains("h1", "Báo cáo kết quả phỏng vấn").should("be.visible");
  });

  it("UC-09-S5 [F7]: an English interview shows its report in English, with the STAR criterion", () => {
    cy.loginAs("base");
    openReport(ids.behavSession, "Interview results report");
    cy.contains("Behavioral interview").should("be.visible");
    cy.get('[aria-label="STAR structure"]').should("exist");
    cy.contains(String(text.behavQ1)).should("be.visible");
    cy.contains("button", "Export PDF").should("be.visible");
    cy.contains("button", "Share report").should("be.visible");
  });

  it("UC-09-S6 [F7]: an unfinished interview has no report yet and links back to the interview", () => {
    cy.loginAs("base");
    cy.visit(`/reports/${ids.openSession}`);
    cy.contains("h1", "Buổi phỏng vấn chưa kết thúc", { timeout: 30000 }).should("be.visible");
    cy.contains("a", "Quay lại buổi phỏng vấn").should("have.attr", "href", `/interview/${ids.openSession}`);
  });

  it("UC-09-S7 [F7]: another user cannot open someone else's report", () => {
    cy.resetData(["empty"]);
    cy.loginAs("empty");
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains("h1", "Không tìm thấy báo cáo", { timeout: 30000 }).should("be.visible");
    cy.contains("Báo cáo này không tồn tại hoặc không thuộc tài khoản của bạn.").should("be.visible");
    cy.contains(String(text.techQ1)).should("not.exist");
  });

  it("UC-09-S8 [F7]: when the server fails, Try again loads the report", () => {
    cy.loginAs("base");
    const api = failRoute("GET", `/api/report/${ids.techSession}`, 500, "SERVER_ERROR");
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains("h1", "Không tải được báo cáo", { timeout: 30000 }).should("be.visible");
    cy.then(() => {
      api.on = false;
    });
    cy.contains("button", "Thử lại").click();
    cy.contains("h1", "Báo cáo kết quả phỏng vấn").should("be.visible");
    cy.contains("6.2").should("be.visible");
  });

  it("UC-09-S9 [F7]: the report fits a 360 px phone screen", () => {
    cy.loginAs("base");
    cy.viewport(360, 740);
    openReport(ids.techSession);
    noHorizontalOverflow();
  });

  // The Reports menu item: /reports lists the finished interviews that have a report.
  it("UC-09-S10 [F7]: the Reports menu lists only finished interviews and opens a report", () => {
    cy.loginAs("base");
    cy.visit("/dashboard");
    cy.contains('nav[aria-label="Điều hướng chính"] a', "Reports").click();
    cy.location("pathname").should("eq", "/reports");
    cy.contains("h1", "Báo cáo").should("be.visible");
    // qa.base: 2 finished interviews (technical, behavioral) and 2 unfinished ones.
    cy.contains("2 báo cáo").should("be.visible");
    cy.get("table tbody tr").should("have.length", 2);
    cy.contains("table tbody tr", "Marketing Intern").should("exist");
    cy.get(`table a[href="/reports/${ids.openSession}"]`).should("not.exist");
    cy.get(`table a[href="/interview/${ids.openSession}"]`).should("not.exist");
    cy.get(`table a[href="/reports/${ids.techSession}"]`).click();
    cy.location("pathname").should("eq", `/reports/${ids.techSession}`);
    cy.contains("h1", "Báo cáo kết quả phỏng vấn", { timeout: 30000 }).should("be.visible");
  });

  it("UC-09-S11 [F7]: an account without a finished interview sees the empty Reports page", () => {
    cy.loginAs("empty");
    cy.visit("/reports");
    cy.contains("Bạn chưa có báo cáo nào").should("be.visible");
    cy.contains("a", "Bắt đầu phỏng vấn mới").should("have.attr", "href", "/interview/new");
  });

  it("UC-09-S12 [F7]: when the list cannot be loaded, Try again loads the Reports page", () => {
    let failing = true;
    cy.intercept("GET", "/api/history*", (req) => {
      if (failing) req.reply({ statusCode: 500, body: { error: { code: "SERVER_ERROR", message: "Stub" } } });
    }).as("history");
    cy.loginAs("base");
    cy.visit("/reports");
    cy.contains("Không tải được danh sách báo cáo").should("be.visible");
    cy.then(() => { failing = false; });
    cy.contains("button", "Thử lại").click();
    cy.get("table tbody tr").should("have.length", 2);
  });

  it("UC-09-S13 [F7]: the Reports page fits a 360 px phone screen", () => {
    cy.loginAs("base");
    cy.viewport(360, 740);
    cy.visit("/reports");
    cy.contains("2 báo cáo").should("be.visible");
    noHorizontalOverflow();
  });
});
