import type { QueryResult, QueryResultRow } from 'pg';

/** The slice of pg's Pool / PoolClient the repositories need. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
}
