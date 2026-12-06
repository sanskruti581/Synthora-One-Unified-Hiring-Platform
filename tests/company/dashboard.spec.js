import { test, expect } from "../../fixtures/test.js";
import { authStatePath, hasCompanyCredentials } from "../../utils/auth.js";

test.use({ storageState: authStatePath });

test.beforeEach(() => {
  test.skip(
    !hasCompanyCredentials,
    "Set E2E_EMAIL and E2E_PASSWORD to run company dashboard tests.",
  );
});

test("authenticated company can open and log out of the dashboard", async ({
  page,
  companyDashboardPage,
}) => {
  await companyDashboardPage.open();

  await expect(companyDashboardPage.dashboardHeading).toBeVisible();
  await expect(companyDashboardPage.hiringDrivesHeading).toBeVisible();
  await expect(companyDashboardPage.createDriveLink).toBeVisible();
  await expect(page.getByText("Total Drives")).toBeVisible();

  await companyDashboardPage.logout();
  await expect(page).toHaveURL(/\/login$/);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("synthora-token")))
    .toBeNull();
});

test("company drive creation exposes required-field validation", async ({
  page,
  companyDashboardPage,
}) => {
  await companyDashboardPage.open();
  await companyDashboardPage.openCreateDrive();

  await expect(
    page.getByRole("heading", { name: "Create Hiring Drive", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Drive Name")).toHaveAttribute("required", "");
  await expect(page.getByLabel("Job Role")).toHaveAttribute("required", "");
  await expect(
    page.getByLabel("Job Description Upload (PDF/DOCX/TXT)"),
  ).toHaveAttribute("required", "");
});

test("company can inspect and cancel an existing drive schedule dialog", async ({
  page,
  companyDashboardPage,
}) => {
  await companyDashboardPage.open();
  const modifyTimeButton = page
    .getByRole("button", { name: "Modify Time" })
    .first();

  test.skip(
    (await modifyTimeButton.count()) === 0,
    "The authenticated company has no existing hiring drives.",
  );

  await modifyTimeButton.click();
  await expect(
    page.getByRole("heading", { name: "Modify Exam Schedule" }),
  ).toBeVisible();
  await expect(page.getByLabel("Exam Date")).toHaveAttribute("required", "");

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("heading", { name: "Modify Exam Schedule" }),
  ).toHaveCount(0);
});

test("company drive details render the students table", async ({
  page,
  companyDashboardPage,
  driveDetailsPage,
}) => {
  await companyDashboardPage.open();
  const detailsLink = page.getByRole("link", { name: "View Details" }).first();

  test.skip(
    (await detailsLink.count()) === 0,
    "The authenticated company has no hiring drives.",
  );

  await detailsLink.click();
  await expect(driveDetailsPage.studentsHeading).toBeVisible();
  await expect(driveDetailsPage.studentsTable).toBeVisible();
  await expect(
    driveDetailsPage.studentsTable.getByRole("columnheader", {
      name: "Student",
    }),
  ).toBeVisible();
});
