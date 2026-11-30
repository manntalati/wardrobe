import type { CategorySummary } from '../domain.js';
import type { CategoryRepository } from '../repositories/types.js';

export class CategoryService {
  constructor(private readonly categories: CategoryRepository) {}

  list(): Promise<CategorySummary[]> {
    return this.categories.listWithPhotoCounts();
  }
}
