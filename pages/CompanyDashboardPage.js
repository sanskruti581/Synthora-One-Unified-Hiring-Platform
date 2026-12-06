export class CompanyDashboardPage {
  constructor(page) {
    this.page = page;
    this.dashboardHeading = page.getByRole("heading", {
      name: "Dashboard",
      exact: true,
    });
    this.hiringDrivesHeading = page.getByRole("heading", {
      name: "Hiring Drives",
    });
    this.createDriveLink = page
      .getByRole("link", { name: "Create Hiring Drive" })
      .first();
    this.logoutButton = page.getByRole("button", { name: "Logout" });
  }

  async open() {
    await this.page.goto("/company/dashboard", {
      waitUntil: "domcontentloaded",
    });
  }

  async openCreateDrive() {
    await this.createDriveLink.click();
  }

  async logout() {
    await this.logoutButton.click();
  }
}
