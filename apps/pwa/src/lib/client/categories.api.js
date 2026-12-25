import { getJson, sendJson } from './http.js';

export const list = () => getJson('/api/categories');
// [{ category, supercategory, expenses, budgets, fallback }]
export const details = () => getJson('/api/categories/details');
export const create = (c) => sendJson('POST', '/api/categories', c);
// Rename and/or move to another supercategory; expenses follow the category.
export const update = (name, c) => sendJson('PUT', '/api/categories/' + encodeURIComponent(name), c);
// Expenses/budgets of the deleted category move to "Непонятно". → { moved, budgets }
export const remove = (name) => sendJson('DELETE', '/api/categories/' + encodeURIComponent(name));
