import ProductEditor from '@/components/admin/ProductEditor';

export default async function ProductEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProductEditor key={id} id={id} />;
}
