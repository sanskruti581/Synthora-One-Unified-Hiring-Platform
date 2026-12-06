export class LoginPage {
  constructor(page) {
    this.page = page;
    this.email = page.getByLabel("Email or Username");
    this.password = page.getByLabel("Password");
    this.submitButton = page.getByRole("button", { name: "Login" });
  }

  async open() {
    await this.page.goto("/login", { waitUntil: "domcontentloaded" });
  }

  async signIn(email, password) {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submitButton.click();
  }
}
