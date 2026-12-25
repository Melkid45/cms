import { notFound } from "next/navigation";
import { WarrantyDocument } from "@/components/builder/order-documents";
import { loadOrder, orderMetadata, type OrderParams } from "../../load";

export const dynamic = "force-dynamic";
export const generateMetadata = (props: OrderParams) => orderMetadata(props, "warranty");
export default async function WarrantyPage(props: OrderParams) {
  const order = await loadOrder(props);
  if (!order.warranty) notFound();
  return <WarrantyDocument order={order} />;
}
