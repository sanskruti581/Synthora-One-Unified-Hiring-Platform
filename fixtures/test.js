import { test as base, expect } from "@playwright/test";
import { CompanyDashboardPage } from "../pages/CompanyDashboardPage.js";
import { CompanyRegistrationPage } from "../pages/CompanyRegistrationPage.js";
import { DriveDetailsPage } from "../pages/DriveDetailsPage.js";
import { HomePage } from "../pages/HomePage.js";
import { LoginPage } from "../pages/LoginPage.js";

export const test = base.extend({
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  companyRegistrationPage: async ({ page }, use) => {
    await use(new CompanyRegistrationPage(page));
  },
  companyDashboardPage: async ({ page }, use) => {
    await use(new CompanyDashboardPage(page));
  },
  driveDetailsPage: async ({ page }, use) => {
    await use(new DriveDetailsPage(page));
  },
});

export { expect };
