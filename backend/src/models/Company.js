import mongoose from "mongoose";

const companySchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true },
    hrName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    username: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    industry: { type: String, trim: true, default: "" },
    companyType: { type: String, trim: true, default: "" },
    accountStatus: { type: String, enum: ["Active", "Inactive"], default: "Active" },
    phone: { type: String, required: true, trim: true },
    website: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true },
);

export default mongoose.model("Company", companySchema);
