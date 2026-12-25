import { notFound } from "next/navigation";
import { InvoiceDocument } from "@/components/builder/order-documents";
import { loadOrder, orderMetadata, type OrderParams } from "../../load";

export const dynamic = "force-dynamic";
export const generateMetadata = (props: OrderParams) => orderMetadata(props, "invoice");
export default async function InvoicePage(props: OrderParams) {
  const order = await loadOrder(props);
  if (!order.invoice) notFound();
  return <InvoiceDocument order={order} />;
}
