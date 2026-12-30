import { asc, desc } from 'drizzle-orm'
import { categoriesFromProducts, directoryCategories, type DirectoryCatalog, type DirectoryProduct } from '../../shared/directory-products'
import type { Database } from '../database/client'
import { projects } from '../database/schema'
import { publishedProject } from './projects'

// Keep the legacy catalog shape and category vocabulary, without sample products.
export async function listDirectoryProducts(database: Database): Promise<DirectoryCatalog> {
  const rows = await database.select().from(projects).where(publishedProject)
    .orderBy(desc(projects.firstPublishedAt), asc(projects.id))
  const products = rows.map((row): DirectoryProduct => ({
    slug: row.slug,
    name: row.name,
    description: row.description ?? row.tagline ?? '',
    category: directoryCategories.find(item => item.label === row.category)?.slug ?? 'other',
    logo: row.logoUrl,
    featured: false,
    openSource: row.isOpenSource,
    addedAt: row.firstPublishedAt?.toISOString() ?? null,
  }))
  return { products, categories: categoriesFromProducts(products), supportsFeaturedSort: false }
}
