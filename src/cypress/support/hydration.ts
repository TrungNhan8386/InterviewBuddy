// next dev sends the HTML before React has attached its handlers. A click or key press sent in that
// gap is lost: a form is submitted as a plain HTML form (page reloads at /login?), a dialog never
// opens, typed text is wiped by hydration. So before an action we wait (up to 20 s) until the target
// element, or an ancestor, carries React's props, i.e. until hydration has reached it.
// Only the four actions below are touched; cy.visit is left alone.

type CommandsApi = {
  overwrite: (
    name: string,
    fn: (original: (...args: unknown[]) => unknown, ...args: unknown[]) => unknown,
  ) => void;
};

function reactReady(element: Element | null): boolean {
  for (let node = element; node; node = node.parentElement) {
    if (Object.keys(node).some((key) => key.startsWith("__reactProps$"))) return true;
  }
  return false;
}

const commands = Cypress.Commands as unknown as CommandsApi;

// Plain promises only: type() calls click() inside itself, so no cy.* command may be queued here.
function whenHydrated(subject: unknown): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      let ready = true;
      try {
        ready = (Cypress.$(subject as never).toArray() as Element[]).every(reactReady);
      } catch {
        ready = true;
      }
      if (ready || Date.now() - started > 20000) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

for (const name of ["click", "type", "check", "select", "selectFile"]) {
  commands.overwrite(name, (original, subject, ...args) => whenHydrated(subject).then(() => original(subject, ...args)));
}

export {};
