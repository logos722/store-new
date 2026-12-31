import { AdminImports } from '@/components/admin/AdminImports';

export default async function AdminImportsPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string | string[] }>;
}) {
  const { job } = await searchParams;
  const id = typeof job === 'string' ? job : '';
  return <AdminImports key={id} jobId={id} />;
}
