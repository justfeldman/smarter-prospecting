import type { DataSource } from "./data-source";
import { mockDataSource } from "./mock";

/** The single place that chooses where data comes from. */
export const dataSource: DataSource = mockDataSource;
