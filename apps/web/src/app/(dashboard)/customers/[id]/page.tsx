import { notFound } from "next/navigation";
import { getCustomerById } from "@/actions/customer";
import { CustomerFormTabs } from "@/components/CustomerFormTabs";

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const res = await getCustomerById(id);

  if (!res.customer) {
    notFound();
  }

  return (
    <CustomerFormTabs
      mode="edit"
      initialCustomer={{
        id: res.customer.id,
        name: res.customer.name,
        document: res.customer.document,
        email: res.customer.email,
        phone: res.customer.phone,
        address: res.customer.address,
        ie: res.customer.ie,
        customerType: res.customer.customerType,
        creditLimit: Number(res.customer.creditLimit || 0),
        active: res.customer.active !== false,
        region: res.customer.region,
        notes: res.customer.notes,
      }}
    />
  );
}
