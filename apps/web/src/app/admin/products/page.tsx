import type { Metadata } from "next";
import { HandCoins, Package, PiggyBank } from "lucide-react";
import {
  AdminAlert,
  AdminFlash,
  AdminPage,
  AdminPageHeader,
  AdminSection,
} from "@/components/admin/admin-ui";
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
      <AdminPage>
        <AdminPageHeader eyebrow="Configuration" title="Products" icon={Package} />
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            Product configuration requires the{" "}
            <code className="text-[0.75rem]">config:write</code> permission.
          </CardContent>
        </Card>
      </AdminPage>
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
    <AdminPage>
      <AdminPageHeader
        eyebrow="Configuration"
        title="Product configuration"
        description="Changes apply to future offers and plans only. Every edit is audited with the previous values."
        icon={Package}
        badges={<Badge variant="danger">config:write</Badge>}
      />

      {query.error ? <AdminAlert>{query.error}</AdminAlert> : null}
      {query.done ? (
        <AdminFlash>{query.done.replace(/_/g, " ")} saved.</AdminFlash>
      ) : null}

      <AdminSection
        title="Savings products"
        description={`${savings.length} configured`}
        action={
          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] text-muted">
            <PiggyBank className="size-3.5" aria-hidden /> Daily savings
          </span>
        }
      >
        {savings.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
              No savings products configured.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {savings.map((product) => (
              <Card key={product.id}>
                <CardHeader>
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <PiggyBank className="size-4" aria-hidden />
                    </span>
                    <div>
                      <CardTitle>{product.name}</CardTitle>
                      <p className="font-mono text-[0.625rem] text-subtle">{product.code}</p>
                    </div>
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
                    <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                      <CheckboxField id={`active_${product.id}`} name="is_active" label="Available to customers" defaultChecked={product.is_active} />
                      <Button type="submit" size="sm" variant="primary">Save product</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </AdminSection>

      <AdminSection
        title="Loan products"
        description={`${loans.length} configured`}
        action={
          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] text-muted">
            <HandCoins className="size-3.5" aria-hidden /> Credit
          </span>
        }
      >
        {loans.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
              No loan products configured.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {loans.map((product) => (
              <Card key={product.id}>
                <CardHeader>
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <HandCoins className="size-4" aria-hidden />
                    </span>
                    <div>
                      <CardTitle>{product.name}</CardTitle>
                      <p className="font-mono text-[0.625rem] text-subtle">{product.code}</p>
                    </div>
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
                    <div className="flex flex-wrap gap-4 border-t border-line pt-3">
                      <CheckboxField id={`active_loan_${product.id}`} name="is_active" label="Available" defaultChecked={product.is_active} />
                      <CheckboxField id={`guarantor_${product.id}`} name="requires_guarantor" label="Guarantor" defaultChecked={product.requires_guarantor} />
                      <CheckboxField id={`collateral_${product.id}`} name="requires_collateral" label="Collateral" defaultChecked={product.requires_collateral} />
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" variant="primary">Save product</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </AdminSection>

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Fees and interest are stored as basis points and deducted at disbursement. Editing a product
        never re-prices an existing offer or loan.
      </p>
    </AdminPage>
  );
}
