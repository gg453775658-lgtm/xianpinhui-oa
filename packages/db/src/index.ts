// Deliberately no API integration or production connection factory in OA-010B.
export { recordFoundationPosting, PostingConflict, type FoundationPostingInput, type FoundationPostingResult } from './posting.js';
export { sql, type SqlStatement } from './sql.js';
export { fieldBigInt, type Database, type Transaction, type Dialect } from './connection.js';
