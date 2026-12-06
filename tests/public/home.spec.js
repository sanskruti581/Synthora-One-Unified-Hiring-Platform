import { test, expect } from "../../fixtures/test.js";

test("homepage renders the main hiring platform content", async ({
  page,
  homePage,
}) => {
  await homePage.open();

  await expect(page).toHaveTitle(/Synthora/);
  await expect(homePage.heroHeading).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Supported Assessment Types" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Register Company" }).first(),
  ).toBeVisible();
});

test("desktop navigation opens login and company registration", async ({
  page,
  homePage,
}) => {
  await homePage.open();
  await page.getByRole("link", { name: "Sign In" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "One login for companies and invited students." }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Register Company" }).click();
  await expect(page).toHaveURL(/\/company\/register$/);
  await expect(
    page.getByRole("heading", { name: "Register Company" }),
  ).toBeVisible();
});

test("mobile navigation opens and routes to sign in", async ({
  page,
  homePage,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await homePage.open();
  await homePage.openMobileNavigation();

  await expect(
    page.getByRole("button", { name: "Close navigation menu" }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: "Sign In" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email or Username")).toBeVisible();
});

test("homepage remains within a narrow mobile viewport", async ({
  page,
  homePage,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await homePage.open();

  await expect(homePage.heroHeading).toBeVisible();
  const hasHorizontalOverflow = await page.locator("body").evaluate(
    (body) => body.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
});
