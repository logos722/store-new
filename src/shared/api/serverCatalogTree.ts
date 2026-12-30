import { cache } from 'react';
import { fetchCatalogTree } from './catalogTree';
import { getApiUrl } from '@/shared/utils/getApiUrl';

// Request-scoped reuse by metadata and page; never persists a tree across requests.
export const getCatalogTree = cache(() => fetchCatalogTree(getApiUrl()));
