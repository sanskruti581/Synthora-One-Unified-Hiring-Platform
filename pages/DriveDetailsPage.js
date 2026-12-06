export class DriveDetailsPage {
  constructor(page) {
    this.page = page;
    this.studentsHeading = page.getByRole("heading", { name: "Students" });
    this.studentsTable = page.getByRole("table").last();
  }
}
