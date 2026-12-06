import { test, expect } from "../../fixtures/test.js";

test("company registration form marks required information", async ({
  page,
  companyRegistrationPage,
}) => {
  await companyRegistrationPage.open();
  await companyRegistrationPage.submitButton.click();

  await expect(page).toHaveURL(/\/company\/register$/);
  await expect(companyRegistrationPage.companyName).toHaveAttribute(
    "required",
    "",
  );
  await expect(companyRegistrationPage.terms).toHaveAttribute("required", "");
  await expect
    .poll(() =>
      companyRegistrationPage.companyName.evaluate((input) => input.validity.valid),
    )
    .toBe(false);
});

test("company registration rejects mismatched passwords without sending data", async ({
  page,
  companyRegistrationPage,
}) => {
  await companyRegistrationPage.open();
  await companyRegistrationPage.fillValidForm({
    password: "Example-password-123!",
  });
  await companyRegistrationPage.confirmPassword.fill("Different-password-456!");
  await companyRegistrationPage.submitButton.click();

  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await expect(page).toHaveURL(/\/company\/register$/);
});
