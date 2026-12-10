import assert from "node:assert/strict";
import test from "node:test";
import proctoringRouter from "./proctoring.routes.js";

const registeredRoutes = proctoringRouter.stack
  .filter((layer) => layer.route)
  .map(({ route }) => route);

test("does not register any integrity-event or snapshot ingestion endpoint", () => {
  const ingestionRoutes = registeredRoutes.filter((route) => route.methods.post);
  assert.equal(ingestionRoutes.length, 0);
});

test("keeps historical recruiter reports and reviews available", () => {
  assert.ok(registeredRoutes.some((route) => route.methods.get && route.path === "/report/:assessment"));
  assert.ok(registeredRoutes.some((route) => route.methods.patch && route.path === "/review"));
});
