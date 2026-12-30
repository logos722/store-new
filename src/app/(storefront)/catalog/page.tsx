import { getCatalogTree } from '@/shared/api/serverCatalogTree';
import { generateCatalogMetadata } from '@/shared/utils/seo';
import CatalogCategories from './CatalogCategories';

export const dynamic = 'force-dynamic';
export const metadata = generateCatalogMetadata();

export default async function CatalogPage() {
  return <CatalogCategories initialTree={await getCatalogTree()} />;
}
