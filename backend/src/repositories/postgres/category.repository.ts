import type { Category, CategorySummary } from '../../domain.js';
import type { CategoryRepository } from '../types.js';
import type { Queryable } from './queryable.js';

interface CategoryRow {
  category_id: string;
  name: string;
  created_at: Date;
}

interface CategorySummaryRow extends CategoryRow {
  photo_count: number;
}

export class PgCategoryRepository implements CategoryRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<Category | null> {
    const { rows } = await this.db.query<CategoryRow>(
      'SELECT category_id, name, created_at FROM categories WHERE category_id = $1',
      [id],
    );
    const row = rows[0];
    return row ? toCategory(row) : null;
  }

  async listWithPhotoCounts(): Promise<CategorySummary[]> {
    const { rows } = await this.db.query<CategorySummaryRow>(
      `SELECT c.category_id, c.name, c.created_at, COUNT(p.photo_id)::int AS photo_count
         FROM categories c
         LEFT JOIN photos p ON p.category_id = c.category_id
        GROUP BY c.category_id
        ORDER BY c.name`,
    );
    return rows.map((row) => ({ ...toCategory(row), photoCount: row.photo_count }));
  }
}

function toCategory(row: CategoryRow): Category {
  return { id: row.category_id, name: row.name, createdAt: row.created_at };
}
