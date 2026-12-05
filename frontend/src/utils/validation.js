// Pure validators: each returns an object { field: message } (empty object = valid).
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
const t = (v) => String(v ?? "").trim();

export const emailError = (v) => (!t(v) ? "Email is required" : !EMAIL.test(t(v)) ? "Enter a valid email address" : "");

export const validateLogin = (v) => clean({ email: emailError(v.email), password: v.password ? "" : "Password is required" });

export const validateRegister = (v) => clean({
  fullName: !t(v.fullName) ? "Full name is required" : t(v.fullName).length < 3 ? "Name must be at least 3 characters" : "",
  email: emailError(v.email),
  password: !v.password ? "Password is required" : v.password.length < 8 ? "Password must be at least 8 characters" : "",
  confirmPassword: !v.confirmPassword ? "Please confirm your password" : v.password !== v.confirmPassword ? "Passwords do not match" : ""
});

export const validateAddress = (v) => clean({
  label: t(v.label) ? "" : "Label is required",
  street: t(v.street) ? "" : "Street is required",
  city: t(v.city) ? "" : "City is required",
  governorate: t(v.governorate) ? "" : "Governorate is required"
});

export const validateCard = (v) => clean({
  number: /^\d{13,19}$/.test(t(v.number).replace(/\s/g, "")) ? "" : "Enter 13 to 19 digits",
  expiry: /^(0[1-9]|1[0-2])\/\d{2}$/.test(t(v.expiry)) ? "" : "Use MM/YY",
  cvv: /^\d{3,4}$/.test(t(v.cvv)) ? "" : "Enter 3 or 4 digits"
});

export const validateProduct = (v) => clean({
  name: t(v.name) ? "" : "Name is required",
  description: t(v.description) ? "" : "Description is required",
  price: Number(v.price) > 0 ? "" : "Price must be more than 0",
  category: t(v.category) ? "" : "Category is required",
  form: t(v.form) ? "" : "Dosage form is required",
  stockQuantity: t(v.stockQuantity) !== "" && Number.isInteger(Number(v.stockQuantity)) && Number(v.stockQuantity) >= 0 ? "" : "Stock must be 0 or more"
});

export const MAX_FILE = 4 * 1024 * 1024;
export function fileError(file) {
  if (!file) return "Choose a file first.";
  if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) return "Only JPG, PNG or PDF files are allowed.";
  if (file.size > MAX_FILE) return "The file is larger than 4 MB.";
  return "";
}
