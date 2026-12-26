// UC-15 Share report by link (F11). Owner: Tài. SCRUM-289.
// The candidate's side of sharing (the dialog on the report page). Links are created and revoked for
// real; the mentor's page (UC-16) is Khang's. Only the error cases and the clipboard are stubbed.
import { failRoute, qa } from "../support/helpers";

const T = {
  explain: "Bất kỳ ai có link đều xem được báo cáo này mà không cần tài khoản.",
  stopConfirm: "Link hiện tại sẽ không mở được nữa. Nếu chia sẻ lại, bạn sẽ nhận một link mới.",
  stopped: "Đã dừng chia sẻ. Link cũ không còn mở được.",
};

describe("UC-15 Share report by link", () => {
  let ids: Record<string, string>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
    });
  });

  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
  });

  const dialog = () => cy.get("dialog[open]");
  const linkInput = () => dialog().find("input[readonly]");

  function openDialog() {
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains("h1", "Báo cáo kết quả phỏng vấn", { timeout: 30000 }).should("be.visible");
    cy.contains("button", "Chia sẻ báo cáo").click();
    dialog().contains("h2", "Chia sẻ báo cáo").should("be.visible");
  }

  it("UC-15-S1 [F11]: the dialog explains what is shared, and Cancel creates no link", () => {
    openDialog();
    dialog().contains(T.explain).should("be.visible");
    dialog().contains("không thấy câu trả lời, CV, JD hay email của bạn").should("be.visible");
    dialog().contains("button", "Hủy").click();
    cy.get("dialog[open]").should("not.exist");
    cy.request(`/api/report/${ids.techSession}/share`).its("body.shared").should("eq", false);
  });

  it("UC-15-S2 [F11]: Create link shows a link that opens the read-only report", () => {
    openDialog();
    dialog().contains("button", "Tạo link").click();
    linkInput()
      .invoke("val")
      .should("match", /\/share\/[A-Za-z0-9_-]{43}$/)
      .then((url) => {
        dialog().contains("Đang chia sẻ từ").should("be.visible");
        cy.request(`/api/report/${ids.techSession}/share`).its("body.shared").should("eq", true);
        cy.clearAllCookies();
        cy.visit(String(url));
        cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
      });
  });

  it("UC-15-S3 [F11]: Copy link puts the full link on the clipboard", () => {
    openDialog();
    dialog().contains("button", "Tạo link").click();
    linkInput().should("exist");
    cy.window().then((win) => {
      cy.stub(win.navigator.clipboard, "writeText").as("copy").resolves();
    });
    dialog().contains("button", "Sao chép link").click();
    dialog().contains("Đã sao chép link.").should("be.visible");
    linkInput().invoke("val").then((url) => {
      cy.get("@copy").should("have.been.calledOnceWith", url);
      expect(String(url)).to.match(/^https?:\/\//);
    });
  });

  it("UC-15-S4 [F11]: opening the dialog again shows the same active link instead of making a new one", () => {
    cy.request<{ url: string }>("POST", `/api/report/${ids.techSession}/share`).its("body.url").then((path) => {
      openDialog();
      linkInput().invoke("val").should("match", new RegExp(`${path}$`));
      dialog().contains("button", "Tạo link").should("not.exist");
      dialog().contains("button", "Dừng chia sẻ").should("be.visible");
    });
  });

  it("UC-15-S5 [F11]: Stop sharing asks for confirmation, then the old link no longer opens", () => {
    cy.request<{ url: string }>("POST", `/api/report/${ids.techSession}/share`).its("body.url").then((path) => {
      openDialog();
      dialog().contains("button", "Dừng chia sẻ").click();
      dialog().contains(T.stopConfirm).should("be.visible");
      dialog().find("button").contains(/^Dừng chia sẻ$/).click();
      dialog().contains(T.stopped).should("be.visible");
      linkInput().should("not.exist");
      cy.request(`/api/report/${ids.techSession}/share`).its("body.shared").should("eq", false);
      cy.clearAllCookies();
      cy.visit(path);
      cy.contains("Đường link này không còn dùng được").should("be.visible");
    });
  });

  it("UC-15-S6 [F11]: cancelling Stop sharing keeps the link working", () => {
    cy.request("POST", `/api/report/${ids.techSession}/share`);
    openDialog();
    dialog().contains("button", "Dừng chia sẻ").click();
    dialog().contains("button", "Hủy").click();
    dialog().contains(T.stopConfirm).should("not.exist");
    linkInput().should("exist");
    cy.request(`/api/report/${ids.techSession}/share`).its("body.shared").should("eq", true);
  });

  it("UC-15-S7 [F11]: when the share status cannot be loaded, Try again loads it", () => {
    const api = failRoute("GET", `/api/report/${ids.techSession}/share`, 500, "SERVER_ERROR", "shareFail");
    openDialog();
    dialog().contains("Không thay đổi được link chia sẻ. Báo cáo vẫn như cũ. Hãy thử lại.").should("be.visible");
    cy.then(() => {
      api.on = false;
    });
    dialog().contains("button", "Thử lại").click();
    dialog().contains("button", "Tạo link").should("be.visible");
  });

  it("UC-15-S8 [F11]: when creating the link fails, an error is shown and no link exists", () => {
    cy.intercept("POST", `/api/report/${ids.techSession}/share`, {
      statusCode: 500,
      body: { error: { code: "SERVER_ERROR", message: "Stubbed" } },
    }).as("create");
    openDialog();
    dialog().contains("button", "Tạo link").click();
    cy.wait("@create");
    dialog().contains('[role="alert"]', "Không thay đổi được link chia sẻ.").should("be.visible");
    linkInput().should("not.exist");
    cy.request(`/api/report/${ids.techSession}/share`).its("body.shared").should("eq", false);
  });
});
