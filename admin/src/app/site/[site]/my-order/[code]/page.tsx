import { MyOrder } from "@/components/builder/my-order";
import { loadOrder, orderMetadata, telegramButton, type OrderParams } from "../load";

export const dynamic = "force-dynamic";
export const generateMetadata = (props: OrderParams) => orderMetadata(props, "order");
export default async function MyOrderPage(props: OrderParams) {
  const order = await loadOrder(props);
  return <MyOrder order={order} telegram={await telegramButton(order)} />;
}
