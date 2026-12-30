export interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
  aliases: string[];
  parentId: string | null;
  sortOrder: number;
  productCount: number;
}

export interface CatalogTree {
  contractVersion: 1;
  catalogVersion: string;
  categories: CatalogCategory[];
}

const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9-]{1,200}$/.test(value);

/** Fail closed: staff or malformed trees must never become public navigation. */
export function parseCatalogTree(value: unknown): CatalogTree {
  if (!value || typeof value !== 'object')
    throw new Error('Invalid catalog tree');
  const dto = value as Record<string, unknown>;
  if (
    dto.contractVersion !== 1 ||
    typeof dto.catalogVersion !== 'string' ||
    !dto.catalogVersion ||
    !Array.isArray(dto.categories) ||
    dto.categories.length > 1000
  )
    throw new Error('Invalid catalog tree');
  const categories: CatalogCategory[] = dto.categories.map(value => {
    if (!value || typeof value !== 'object')
      throw new Error('Invalid category');
    const node = value as Record<string, unknown>;
    if (
      !identifier(node.id) ||
      !identifier(node.slug) ||
      typeof node.name !== 'string' ||
      !node.name.trim() ||
      !Array.isArray(node.aliases) ||
      !node.aliases.every(identifier) ||
      (node.parentId !== null && !identifier(node.parentId)) ||
      !Number.isSafeInteger(node.sortOrder) ||
      !Number.isSafeInteger(node.productCount) ||
      Number(node.productCount) < 0 ||
      node.active === false ||
      node.status === 'draft'
    )
      throw new Error('Invalid category');
    return {
      id: node.id,
      slug: node.slug,
      name: node.name,
      aliases: node.aliases,
      parentId: node.parentId as string | null,
      sortOrder: Number(node.sortOrder),
      productCount: Number(node.productCount),
    };
  });
  const byId = new Map(categories.map(node => [node.id, node]));
  if (byId.size !== categories.length) throw new Error('Duplicate category');
  const names = new Map<string, string>();
  for (const node of categories) {
    for (const key of [node.id, node.slug, ...node.aliases]) {
      if (names.has(key) && names.get(key) !== node.id)
        throw new Error('Ambiguous category');
      names.set(key, node.id);
    }
    const visited = new Set([node.id]);
    let parentId = node.parentId;
    while (parentId !== null) {
      if (visited.has(parentId) || !byId.has(parentId))
        throw new Error('Invalid category ancestry');
      visited.add(parentId);
      parentId = byId.get(parentId)!.parentId;
    }
  }
  return {
    contractVersion: 1,
    catalogVersion: dto.catalogVersion,
    categories: categories.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    ),
  };
}

export function resolveCatalogCategory(tree: CatalogTree, identifier: string) {
  return tree.categories.find(
    node =>
      node.id === identifier ||
      node.slug === identifier ||
      node.aliases.includes(identifier),
  );
}

export function catalogCategoryPath(
  tree: CatalogTree,
  id: string,
): CatalogCategory[] {
  const path: CatalogCategory[] = [];
  let byId = categoryIndexes.get(tree);
  if (!byId) {
    byId = new Map(tree.categories.map(category => [category.id, category]));
    categoryIndexes.set(tree, byId);
  }
  let node = byId.get(id);
  while (node) {
    path.unshift(node);
    node = node.parentId === null ? undefined : byId.get(node.parentId);
  }
  return path;
}

const categoryIndexes = new WeakMap<
  CatalogTree,
  Map<string, CatalogCategory>
>();

export const catalogCategoryHref = (category: CatalogCategory) =>
  `/catalog/${encodeURIComponent(category.slug)}`;

export async function fetchCatalogTree(
  baseUrl = '',
  signal?: AbortSignal,
): Promise<CatalogTree> {
  const response = await fetch(`${baseUrl}/api/catalog-tree`, {
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
      : AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new Error(`Не удалось загрузить каталог: ${response.status}`);
  return parseCatalogTree(await response.json());
}
