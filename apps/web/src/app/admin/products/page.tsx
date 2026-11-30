import type { Metadata } from "next";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { TextField, CheckboxField } from "@/components/forms/primitives";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  updateLoanProductAction,
  updateSavingsProductAction,
} from "@/server/actions/admin-config";

export const metadata: Metadata = { title: "Products", robots: { index: false } };

type SavingsProduct = {
  id: string;
  code: string;
  name: string;
  daily_amount_kobo: string;
  min_daily_kobo: string;
  max_daily_kobo: string;
  durations: number[];
  grace_days: number;
  display_order: number;
  is_active: boolean;
};

type LoanProduct = {
  id: string;
  code: string;
  name: string;
  min_loan_kobo: string;
  max_loan_kobo: string;
  interest_rate_bps: number;
  processing_fee_bps: number | null;
  insurance_fee_bps: number | null;
  tenor_months: number[];
  requires_guarantor: boolean;
  requires_collateral: boolean;
  is_active: boolean;
};

const nairaInput = (kobo: string): string => String(Number(kobo) / 100);
const monthsInput = (values: number[]): string => (values ?? []).join(", ");

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();
  const query = await searchParams;

  if (!permissions.includes("config:write")) {
    return (
      <div className="space-y-3">
        <h1 className="text-[1.5rem] font-semibold text-ink-900">Products</h1>
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            Product configuration requires the config:write permission.
          </CardContent>
        </Card>
      </div>
    );
  }

  const admin = createSupabaseAdminClient();
  const [{ data: savingsData }, { data: loanData }] = await Promise.all([
    admin
      .from("savings_products")
      .select("*")
      .order("display_order", { ascending: true }),
    admin.from("loan_products").select("*").order("code", { ascending: true }),
  ]);

  const savings = (savingsData ?? []) as unknown as SavingsProduct[];
  const loans = (loanData ?? []) as unknown as LoanProduct[];

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">
            Product configuration
          </h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Changes apply to future offers and plans only. Every edit is audited with the previous
            values.
          </p>
        </div>
        <Badge variant="danger">config:write</Badge>
      </div>

      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}
      {query.done ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          {query.done.replace(/_/g, " ")} saved.
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-[1.125rem] font-semibold text-ink-900">Savings products</h2>
        {savings.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-[0.8125rem] text-muted">
              No savings products configured.
            </CardContent>
          </Card>
        ) : (
          savings.map((product) => (
            <Card key={product.id}>
              <CardHeader>
                <div>
                  <CardTitle>{product.name}</CardTitle>
                  <p className="mt-1 font-mono text-[0.625rem] text-subtle">{product.code}</p>
                </div>
                <Badge variant={product.is_active ? "success" : "neutral"}>
                  {product.is_active ? "Active" : "Inactive"}
                </Badge>
              </CardHeader>
              <CardContent>
                <form action={updateSavingsProductAction} className="space-y-3">
                  <input type="hidden" name="id" value={product.id} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <TextField id={`daily_${product.id}`} name="daily_amount" label="Daily (₦)" defaultValue={nairaInput(product.daily_amount_kobo)} />
                    <TextField id={`min_${product.id}`} name="min_daily" label="Minimum (₦)" defaultValue={nairaInput(product.min_daily_kobo)} />
                    <TextField id={`max_${product.id}`} name="max_daily" label="Maximum (₦)" defaultValue={nairaInput(product.max_daily_kobo)} />
                    <TextField id={`durations_${product.id}`} name="durations" label="Durations (days, comma separated)" defaultValue={monthsInput(product.durations)} />
                    <TextField id={`grace_${product.id}`} name="grace_days" label="Grace days" defaultValue={String(product.grace_days)} />
                    <TextField id={`order_${product.id}`} name="display_order" label="Display order" defaultValue={String(product.display_order)} />
                  </div>
                  <CheckboxField id={`active_${product.id}`} name="is_active" label="Available to customers" defaultChecked={product.is_active} />
                  <Button type="submit" size="sm" variant="primary">Save product</Button>
                </form>
              </CardContent>
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-[1.125rem] font-semibold text-ink-900">Loan products</h2>
        {loans.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-[0.8125rem] text-muted">
              No loan products configured.
            </CardContent>
          </Card>
        ) : (
          loans.map((product) => (
            <Card key={product.id}>
              <CardHeader>
                <div>
                  <CardTitle>{product.name}</CardTitle>
                  <p className="mt-1 font-mono text-[0.625rem] text-subtle">{product.code}</p>
                </div>
                <Badge variant={product.is_active ? "success" : "neutral"}>
                  {product.is_active ? "Active" : "Inactive"}
                </Badge>
              </CardHeader>
              <CardContent>
                <form action={updateLoanProductAction} className="space-y-3">
                  <input type="hidden" name="id" value={product.id} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <TextField id={`min_loan_${product.id}`} name="min_loan" label="Minimum (₦)" defaultValue={nairaInput(product.min_loan_kobo)} />
                    <TextField id={`max_loan_${product.id}`} name="max_loan" label="Maximum (₦)" defaultValue={nairaInput(product.max_loan_kobo)} />
                    <TextField id={`interest_${product.id}`} name="interest_rate_bps" label="Interest (bps)" defaultValue={String(product.interest_rate_bps)} />
                    <TextField id={`processing_${product.id}`} name="processing_fee_bps" label="Processing fee (bps)" defaultValue={String(product.processing_fee_bps ?? 0)} />
                    <TextField id={`insurance_${product.id}`} name="insurance_fee_bps" label="Insurance fee (bps)" defaultValue={String(product.insurance_fee_bps ?? 0)} />
                    <TextField id={`tenors_${product.id}`} name="tenors" label="Tenors (months, comma separated)" defaultValue={monthsInput(product.tenor_months)} />
                  </div>
                  <div className="flex flex-wrap gap-5">
                    <CheckboxField id={`active_loan_${product.id}`} name="is_active" label="Available to customers" defaultChecked={product.is_active} />
                    <CheckboxField id={`guarantor_${product.id}`} name="requires_guarantor" label="Requires a guarantor" defaultChecked={product.requires_guarantor} />
                    <CheckboxField id={`collateral_${product.id}`} name="requires_collateral" label="Requires collateral" defaultChecked={product.requires_collateral} />
                  </div>
                  <Button type="submit" size="sm" variant="primary">Save product</Button>
                </form>
              </CardContent>
            </Card>
          ))
        )}
      </section>

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Fees and interest are stored as basis points and deducted at disbursement. Editing a product
        never re-prices an existing offer or loan.
      </p>
    </div>
  );
}
