import { test, expect } from "../../fixtures/test.js";
import { randomUUID } from "node:crypto";
import { hasCompanyCredentials } from "../../utils/auth.js";

test("login form requires both credentials before submission", async ({
  page,
  loginPage,
}) => {
  await loginPage.open();
  await loginPage.submitButton.click();

  await expect(page).toHaveURL(/\/login$/);
  await expect
    .poll(() => loginPage.email.evaluate((input) => input.validity.valid))
    .toBe(false);
  await expect(loginPage.password).toHaveAttribute("required", "");
});

test("invalid credentials show an authentication error", async ({
  page,
  loginPage,
}) => {
  await loginPage.open();
  await loginPage.signIn(
    `playwright-${randomUUID()}@example.invalid`,
    "Invalid-password-123!",
  );

  await expect(loginPage.submitButton).toHaveText("Login");
  await expect(
    page.getByText(/Invalid email or password|Login failed|check your credentials/i),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("company credentials sign in successfully", async ({ page, loginPage }) => {
  test.skip(
    !hasCompanyCredentials,
    "Set E2E_EMAIL and E2E_PASSWORD to run successful login coverage.",
  );

  await loginPage.open();
  await loginPage.signIn(process.env.E2E_EMAIL, process.env.E2E_PASSWORD);

  await expect(page).toHaveURL(/\/company\/dashboard(?:[/?#]|$)/);
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
});
