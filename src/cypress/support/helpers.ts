// Small helpers for the system tests. Owner: Khang (SCRUM-293).

/** Sets the value of a React-controlled input or textarea at once (typing 3,000 characters is slow). */
export function fillReact(selector: string, value: string) {
  // Wait until React has hydrated the element, otherwise hydration resets the value.
  cy.get(selector).should(($el) => {
    expect(Object.keys($el[0]).some((key) => key.startsWith("__react")), "hydrated").to.eq(true);
  });
  cy.get(selector).then(($el) => {
    const el = $el[0] as HTMLInputElement | HTMLTextAreaElement;
    // The element lives in the app's iframe, so use that window's prototypes.
    const win = el.ownerDocument.defaultView as Window & typeof globalThis;
    const proto = el.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** A string of exactly n characters. */
export const text = (n: number, seed = "Kinh nghiệm React và Git. ") => seed.repeat(Math.ceil(n / seed.length)).slice(0, n);

export type QaIds = {
  ids: {
    base: Record<string, string>;
    uc17: Record<string, string>;
  };
  text: Record<string, string | string[]>;
};

/** Fixed ids and texts of the seeded data (scripts/qa-seed.mjs). */
export const qa = () => cy.task<QaIds>("seed:ids");

/** Creates (or returns) the share link of a report as the signed-in owner. */
export const shareReport = (sessionId: string) =>
  cy.request<{ token: string; url: string }>("POST", `/api/report/${sessionId}/share`).its("body");

/** The page has no horizontal scroll bar (mobile layout check, 360 px). */
export function noHorizontalOverflow() {
  cy.document().then((doc) => {
    expect(doc.documentElement.scrollWidth, "page width").to.be.at.most(doc.documentElement.clientWidth + 1);
  });
}

/**
 * Makes a route answer with an error until `.on` is set to false, e.g.
 *   const api = failRoute("GET", "/api/history*", 500, "SERVER_ERROR");  …  cy.then(() => { api.on = false; });
 * (The dev server can call a route twice on load, so `times: 1` is not enough.)
 */
export function failRoute(method: "GET" | "POST" | "PUT" | "DELETE", url: string, status: number, code: string, alias = "failing") {
  const state = { on: true };
  cy.intercept(method, url, (req) => {
    if (state.on) req.reply({ statusCode: status, body: { error: { code, message: `Stubbed ${code}` } } });
  }).as(alias);
  return state;
}
