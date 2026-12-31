// AC-04-shaped in-memory fixture, used only by smoke-admin and browser checks.
export function createReferencesFixture() {
  let version = 1;
  let sequence = 0;
  const categories = [
    {
      id: 'root',
      name: 'Каталог',
      slug: 'PVC',
      parentId: null,
      sortOrder: 0,
      active: true,
      aliases: [],
      legacyGroupIds: [],
      revision: 1,
    },
    {
      id: 'occupied',
      name: 'Занятая категория',
      slug: 'occupied',
      parentId: 'root',
      sortOrder: 0,
      active: true,
      aliases: [],
      legacyGroupIds: [],
      revision: 1,
    },
    {
      id: 'empty',
      name: 'Пустая категория',
      slug: 'empty',
      parentId: 'root',
      sortOrder: 1,
      active: true,
      aliases: [],
      legacyGroupIds: [],
      revision: 1,
    },
  ];
  const definitions = Array.from({ length: 101 }, (_, index) => ({
    id: `definition-${index}`,
    name: index === 0 ? 'Используемый материал' : `Характеристика ${index}`,
    type:
      index === 0
        ? 'enum'
        : index === 1
          ? 'number'
          : index === 2
            ? 'bool'
            : 'text',
    unit: index === 1 ? 'мм' : null,
    options: index === 0 ? [{ id: 'pvc', label: 'ПВХ' }] : [],
    categoryIds: [],
    filterable: false,
    revision: 1,
  }));
  return function handleReferences(req, res, body, authorized) {
    const url = new URL(req.url, 'http://fixture.invalid');
    const match =
      /^\/api\/admin\/(categories|attribute-definitions)(?:\/([^/]+))?$/.exec(
        url.pathname,
      );
    if (!match) return false;
    const fail = (status, code) =>
      res.writeHead(status).end(JSON.stringify({ error: { code } }));
    if (!authorized) {
      fail(401, 'AUTH_REQUIRED');
      return true;
    }
    const kind = match[1],
      id = match[2];
    const items = kind === 'categories' ? categories : definitions;
    const key = kind === 'categories' ? 'category' : 'definition';
    const envelope = () => ({
      contractVersion: 1,
      catalogVersion: `fixture-${version}`,
    });
    if (req.method === 'GET') {
      if (kind === 'categories')
        res.end(JSON.stringify({ ...envelope(), categories }));
      else {
        const page = Number(url.searchParams.get('page') || 1),
          limit = Number(url.searchParams.get('limit') || 20);
        res.end(
          JSON.stringify({
            ...envelope(),
            items: items.slice((page - 1) * limit, page * limit),
            page,
            limit,
            total: items.length,
            totalPages: Math.ceil(items.length / limit),
          }),
        );
      }
      return true;
    }
    if (
      req.headers['x-csrf-token'] !== 'c'.repeat(43) ||
      req.headers.origin !== authorized
    ) {
      fail(403, 'CSRF_INVALID');
      return true;
    }
    const input = JSON.parse(body);
    const item = items.find(item => item.id === id);
    if (id && !item) {
      fail(404, 'CATEGORY_NOT_FOUND');
      return true;
    }
    if (item && input.revision !== item.revision) {
      fail(409, 'REVISION_CONFLICT');
      return true;
    }
    if (
      id === 'occupied' &&
      (req.method === 'DELETE' || input.active === false)
    ) {
      fail(409, 'REFERENCE_IN_USE');
      return true;
    }
    if (
      id === 'definition-0' &&
      (req.method === 'DELETE' ||
        input.type !== 'enum' ||
        !input.options.some(option => option.id === 'pvc'))
    ) {
      fail(409, 'DEFINITION_IN_USE');
      return true;
    }
    if (kind === 'categories' && input.parentId) {
      let node = categories.find(node => node.id === input.parentId);
      while (node) {
        if (node.id === id) {
          fail(409, 'CATEGORY_CYCLE');
          return true;
        }
        node = categories.find(parent => parent.id === node.parentId);
      }
    }
    if (req.method === 'DELETE') {
      if (
        kind === 'categories' &&
        (item.aliases.length || categories.some(node => node.parentId === id))
      ) {
        fail(409, 'CATEGORY_IN_USE');
        return true;
      }
      items.splice(items.indexOf(item), 1);
      version++;
      res.writeHead(204).end();
      return true;
    }
    const saved = item || {
      id: `created-${++sequence}`,
      revision: 0,
      ...(kind === 'categories' ? { aliases: [], legacyGroupIds: [] } : {}),
    };
    if (item && kind === 'categories' && input.slug !== item.slug)
      saved.aliases.push(item.slug);
    Object.assign(saved, input, { revision: saved.revision + 1 });
    if (!item) items.push(saved);
    version++;
    res.writeHead(item ? 200 : 201).end(
      JSON.stringify({
        ...envelope(),
        [key]: saved,
        invalidation: 'pending',
      }),
    );
    return true;
  };
}
