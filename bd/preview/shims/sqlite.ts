/** The part of node:sqlite that the store uses, over SQLite compiled for browsers. */
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";

type Value = string | number | null;
type Row = Record<string, Value>;
const SQL = await initSqlJs();

export class StatementSync {
  constructor(
    private readonly db: InstanceType<typeof SQL.Database>,
    private readonly sql: string,
  ) {}
  private statement: ReturnType<typeof this.db.prepare> | undefined;

  all(...values: Value[]): Row[] {
    const statement = (this.statement ??= this.db.prepare(this.sql));
    statement.bind(values);
    const rows: Row[] = [];
    while (statement.step()) rows.push(statement.getAsObject() as Row);
    statement.reset();
    return rows;
  }
  get(...values: Value[]): Row | undefined {
    return this.all(...values)[0];
  }
  run(...values: Value[]) {
    this.all(...values);
    return { changes: this.db.getRowsModified() };
  }
}

export class DatabaseSync {
  private readonly db = new SQL.Database();
  exec(sql: string) {
    this.db.exec(sql);
  }
  prepare(sql: string) {
    return new StatementSync(this.db, sql);
  }
}
