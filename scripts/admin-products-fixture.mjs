// Contract-shaped AC-12 fixture only; it does not implement Mongo CAS or ERP imports.
export function createProductsFixture() {
  const products = Array.from({ length: 22 }, (_, index) => ({
    contractVersion: 1,
    id: `fixture-${index}`,
    slug: `fixture-${index}`,
    revision: 1,
    publication: 'draft',
    hasUnpublishedChanges: true,
    draft: {
      name: `Товар ${index}`,
      description: '',
      categoryId: 'occupied',
      attributes: [],
      gallery: [],
    },
    published: null,
    erp: {
      importId: 'fixture-import',
      presence: index === 1 ? 'missing' : 'present',
      sourceName: `Имя 1С ${index}`,
      article: `ART-${index}`,
      price: index === 1 ? null : 125.5,
      quantity: index === 1 ? null : 7,
      priceTypeId: 'price-type',
      currency: 'RUB',
      unit: 'шт',
      unitCode: '796',
      groupId: 'legacy',
    },
    updatedAt: new Date().toISOString(),
    updatedBy: 'fixture-staff',
  }));
  const assets = new Map();
  let version = 1;
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVp8AAAAASUVORK5CYII=',
    'base64',
  );
  return function handleProducts(req, res, body, origin) {
    const url = new URL(req.url, 'http://fixture.invalid');
    const match =
      /^\/api\/admin\/(products|media)(?:\/([^/]+))?(?:\/(preview|publish))?$/.exec(
        url.pathname,
      );
    if (!match) return false;
    const fail = (status, code) =>
      res.writeHead(status).end(JSON.stringify({ error: { code } }));
    if (!origin) {
      fail(401, 'AUTH_REQUIRED');
      return true;
    }
    if (
      req.method !== 'GET' &&
      (req.headers.origin !== origin ||
        req.headers['x-csrf-token'] !== 'c'.repeat(43))
    ) {
      fail(403, 'CSRF_INVALID');
      return true;
    }
    const send = value => res.end(JSON.stringify(value));
    const [, kind, id, action] = match;
    if (kind === 'media') {
      if (req.method === 'POST' && !id) {
        // The real AC-11 verifies/decode/re-encodes images. This fixture only checks multipart forwarding.
        const owner = /name="productExternalId"\r\n\r\n([^\r]+)/.exec(
          body,
        )?.[1];
        if (
          !products.some(product => product.id === owner) ||
          !body.includes('name="file"')
        ) {
          fail(422, 'VALIDATION_FAILED');
          return true;
        }
        const assetId = `00000000-0000-4000-8000-${String(assets.size + 1).padStart(12, '0')}`;
        assets.set(assetId, owner);
        res.statusCode = 201;
        send({
          contractVersion: 1,
          asset: {
            id: assetId,
            productExternalId: owner,
            previewUrl: `/api/admin/media/${assetId}/preview`,
          },
        });
      } else if (
        req.method === 'GET' &&
        action === 'preview' &&
        assets.has(id)
      ) {
        res.setHeader('Content-Type', 'image/png');
        res.end(pixel);
      } else fail(404, 'ASSET_NOT_FOUND');
      return true;
    }
    if (!id && req.method === 'GET') {
      const page = Number(url.searchParams.get('page') || 1),
        limit = Number(url.searchParams.get('limit') || 20);
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const filtered = products.filter(
        product =>
          [product.id, product.draft.name, product.erp.article].some(value =>
            value.toLowerCase().includes(q),
          ) &&
          (!url.searchParams.get('categoryId') ||
            product.draft.categoryId === url.searchParams.get('categoryId')) &&
          (!url.searchParams.get('publication') ||
            product.publication === url.searchParams.get('publication')) &&
          (!url.searchParams.get('erp') ||
            product.erp.presence === url.searchParams.get('erp')),
      );
      send({
        contractVersion: 1,
        items: filtered
          .slice((page - 1) * limit, page * limit)
          .map(product => ({
            id: product.id,
            slug: product.slug,
            revision: product.revision,
            publication: product.publication,
            hasUnpublishedChanges: product.hasUnpublishedChanges,
            name: product.draft.name,
            article: product.erp.article,
            erpPresence: product.erp.presence,
            updatedAt: product.updatedAt,
            updatedBy: product.updatedBy,
          })),
        page,
        limit,
        total: filtered.length,
        totalPages: Math.ceil(filtered.length / limit),
      });
      return true;
    }
    const product = products.find(product => product.id === id);
    if (!product) {
      fail(404, 'PRODUCT_NOT_FOUND');
      return true;
    }
    if (req.method === 'GET') {
      if (action === 'preview') {
        send({
          contractVersion: 1,
          revision: product.revision,
          catalogVersion: `fixture-${version}`,
          product: {
            id,
            slug: product.slug,
            ...product.draft,
            price: product.erp.price,
            stock: product.erp.quantity || 0,
            canPurchase: product.erp.presence === 'present',
            reason: product.erp.presence === 'missing' ? 'missing' : null,
            gallery: product.draft.gallery.map(image => ({
              id: image.assetId,
              url: `/api/admin/media/${image.assetId}/preview`,
              alt: image.alt,
            })),
            attributes: product.draft.attributes.map(attribute =>
              attribute.type === 'number'
                ? { ...attribute, unit: 'мм' }
                : attribute,
            ),
            characteristics: Object.fromEntries(
              product.draft.attributes.map(attribute => [
                attribute.definitionId,
                String(attribute.value),
              ]),
            ),
          },
        });
      } else send(product);
      return true;
    }
    const data = JSON.parse(body);
    if (data.revision !== product.revision) {
      fail(409, 'REVISION_CONFLICT');
      return true;
    }
    if (req.method === 'PATCH' && !action) {
      product.draft = structuredClone(data.draft);
      product.hasUnpublishedChanges = true;
      product.revision++;
      send(product);
    } else if (req.method === 'POST' && action === 'publish') {
      if (!product.draft.name.trim() || !product.draft.categoryId) {
        fail(422, 'PUBLISH_INVALID');
        return true;
      }
      product.revision++;
      product.publication = 'published';
      product.hasUnpublishedChanges = false;
      product.published = {
        revision: product.revision,
        content: structuredClone(product.draft),
        publishedAt: new Date().toISOString(),
        publishedBy: 'fixture-staff',
      };
      send({
        contractVersion: 1,
        product,
        catalogVersion: `fixture-${++version}`,
        invalidation: 'complete',
      });
    } else fail(404, 'NOT_FOUND');
    return true;
  };
}
