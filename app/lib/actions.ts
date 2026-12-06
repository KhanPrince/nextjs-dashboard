"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import postgres from "postgres";

// Authenticate imports
import { signIn } from "@/app/auth";
import { AuthError } from "next-auth";
import {
  LoginFormSchema,
  LoginFormState,
  InvoiceFormSchema,
  InvoiceFormState,
} from "./definitions";

const sql = postgres(process.env.POSTGRES_URL!, { ssl: "require" });

// Authentication server Action
export async function authenticate(
  prevState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const rawInputs = {
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  };
  // 1. Validate fields with Zod
  const validatedFields = LoginFormSchema.safeParse(rawInputs);
  // 2. Return field-specific errors early if validation fails
  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
      message: "Please fix the errors above.",
      inputs: {
        email: rawInputs.email,
      },
    };
  }
  // 3. Attempt NextAuth sign-in
  try {
    await signIn("credentials", formData);
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin":
          return { message: "Invalid email or password." };
        default:
          return { message: "Something went wrong. Please try again" };
      }
    }
    throw error; // Re-throw NEXT_REDIRECT so navigation works
  }
}
// create Invoice server Action
const CreateInvoice = InvoiceFormSchema.omit({ id: true, date: true });
export async function createInvoice(
  prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  const rawInputs = {
    customerId: formData.get("customerId")?.toString(),
    amount: formData.get("amount")?.toString(),
    status: formData.get("status")?.toString(),
  };
  // Validate form using Zod
  const validatedFields = CreateInvoice.safeParse(rawInputs);

  // If form validation fails, return errors early. Otherwise, continue.
  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
      message: "Missing Fields. Failed to Create Invoice.",
      inputs: {
        customerId: rawInputs.customerId,
        amount: rawInputs.amount,
        status: rawInputs.status,
      },
    };
  }

  // Prepare data for insertion into the database
  const { customerId, amount, status } = validatedFields.data;
  const amountInCents = amount * 100;
  const date = new Date().toISOString().split("T")[0];

  // Insert data into the database
  try {
    await sql`
      INSERT INTO invoices (customer_id, amount, status, date)
      VALUES (${customerId}, ${amountInCents}, ${status}, ${date})
    `;
  } catch (error) {
    // If a database error occurs, return a more specific error.
    return {
      message: "Database Error: Failed to Create Invoice.",
    };
  }

  // Revalidate the cache for the invoices page and redirect the user.
  revalidatePath("/dashboard/invoices");
  redirect("/dashboard/invoices");
}
// update Invoice server Action
const UpdateInvoice = InvoiceFormSchema.omit({ id: true, date: true });
export async function updateInvoice(
  id: string,
  prevState: InvoiceFormState,
  formData: FormData,
) {
  const validatedUpdateFields = UpdateInvoice.safeParse({
    customerId: formData.get("customerId"),
    amount: formData.get("amount"),
    status: formData.get("status"),
  });
  // If form validation fails, return errors early. Otherwise, continue.
  if (!validatedUpdateFields.success) {
    return {
      errors: validatedUpdateFields.error.flatten().fieldErrors,
      message: "Missing Fields. Failed to Update Invoice.",
    };
  }

  const { customerId, amount, status } = validatedUpdateFields.data;
  const amountInCents = amount * 100;
  try {
    await sql`
  UPDATE invoices
  SET customer_id = ${customerId}, amount = ${amountInCents}, status = ${status}
  WHERE id = ${id}
  `;
  } catch (err) {
    return {
      message: "Database error: Failed to update Invoice",
    };
  }

  revalidatePath("/dashboard/invoices");
  redirect("/dashboard/invoices");
}
// deleteInvoice server Action
export async function deleteInvoice(id: string) {
  await sql`DELETE FROM invoices WHERE id = ${id}`;
  revalidatePath("/dashboard/invoices");
}
