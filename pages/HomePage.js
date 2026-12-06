export class HomePage {
  constructor(page) {
    this.page = page;
    this.heroHeading = page.getByRole("heading", {
      name: "Hire Smarter. Interview Faster. Choose With Confidence.",
    });
    this.menuButton = page.getByRole("button", { name: "Open navigation menu" });
  }

  async open() {
    await this.page.goto("/", { waitUntil: "domcontentloaded" });
  }

  async openMobileNavigation() {
    await this.menuButton.click();
  }

  async navigateToLogin() {
    await this.page.getByRole("link", { name: "Login" }).click();
  }

  async navigateToCompanyRegistration() {
    await this.page.getByRole("link", { name: "Register Company" }).first().click();
  }
}
