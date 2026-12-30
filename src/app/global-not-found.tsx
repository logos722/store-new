import StorefrontRootLayout from './(storefront)/layout';
import StorefrontNotFound from './(storefront)/not-found';

export { metadata } from './(storefront)/not-found';

// Next's global fallback must supply its document when using multiple roots.
export default function GlobalNotFound() {
  return (
    <StorefrontRootLayout>
      <StorefrontNotFound />
    </StorefrontRootLayout>
  );
}
