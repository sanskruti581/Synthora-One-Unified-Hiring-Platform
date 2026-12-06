export class CompanyRegistrationPage {
  constructor(page) {
    this.page = page;
    this.companyName = page.getByLabel("Company Name");
    this.hrName = page.getByLabel("HR Name");
    this.email = page.getByLabel("Official Company Email");
    this.phone = page.getByLabel("Phone Number");
    this.website = page.getByLabel("Company Website");
    this.password = page.getByLabel("Create Password");
    this.confirmPassword = page.getByLabel("Confirm Password");
    this.terms = page.getByRole("checkbox", {
      name: "I Agree to Terms & Conditions",
    });
    this.submitButton = page.getByRole("button", {
      name: "Register Company",
    });
  }

  async open() {
    await this.page.goto("/company/register", {
      waitUntil: "domcontentloaded",
    });
  }

  async fillValidForm({ password = "Example-password-123!" } = {}) {
    await this.companyName.fill("Example Hiring Company");
    await this.hrName.fill("Test Recruiter");
    await this.email.fill("recruiter@example.invalid");
    await this.phone.fill("5551234567");
    await this.website.fill("https://example.invalid");
    await this.password.fill(password);
    await this.confirmPassword.fill(password);
    await this.terms.check();
  }
}
