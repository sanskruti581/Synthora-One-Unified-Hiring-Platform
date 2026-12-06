import { chromium, expect } from "@playwright/test";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { authStatePath, hasCompanyCredentials } from "../utils/auth.js";

export default async function globalSetup(config) {
  if (!process.env.E2E_EMAIL && !process.env.E2E_PASSWORD) {
    await rm(path.dirname(authStatePath), { recursive: true, force: true });
    console.info(
      "E2E credentials not configured; authenticated tests will be skipped.",
    );
    return;
  }

  if (!hasCompanyCredentials) {
    throw new Error("Set both E2E_EMAIL and E2E_PASSWORD to enable authenticated tests.");
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const baseURL = config.projects[0].use.baseURL || config.use.baseURL;
    await page.goto(new URL("/login", baseURL).toString(), {
      waitUntil: "domcontentloaded",
    });
    await page.getByLabel("Email or Username").fill(process.env.E2E_EMAIL);
    await page.getByLabel("Password").fill(process.env.E2E_PASSWORD);
    await page.getByRole("button", { name: "Login" }).click();

    await expect(page).toHaveURL(/\/company\/dashboard(?:[/?#]|$)/);
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();

    await mkdir(path.dirname(authStatePath), { recursive: true });
    await page.context().storageState({ path: authStatePath });
  } finally {
    await browser.close();
  }
}
