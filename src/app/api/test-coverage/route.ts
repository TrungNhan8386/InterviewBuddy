// Test-only hook for the system test coverage (SCRUM-288). Owner: Tài.
// npm run test:system starts `next dev` with NODE_V8_COVERAGE and SYSTEM_TEST_COVERAGE=1; at the end
// of the Cypress run it calls this route so the server writes its V8 coverage files before it is
// stopped. In every other case (normal dev, build, production) the route does not exist: 404.
import { takeCoverage } from "node:v8";

export const dynamic = "force-dynamic";

export function POST() {
  if (process.env.SYSTEM_TEST_COVERAGE !== "1" || !process.env.NODE_V8_COVERAGE) {
    return new Response(null, { status: 404 });
  }
  takeCoverage();
  return Response.json({ written: true });
}
