import * as store from '../store/db.js';
import { json, path } from './respond.js';

// /api/categories/:name — the category name is URL-encoded in the path.
const PREFIX = '/api/categories/';
const nameOf = (req) => decodeURIComponent(path(req).slice(PREFIX.length));
const isItem = (req) => path(req).startsWith(PREFIX) && path(req).length > PREFIX.length;

// Validation / not-found / duplicate errors from the store carry a status.
const guarded = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    if (e instanceof store.CategoryError) return json({ error: e.message }, e.status);
    throw e;
  }
};

export const categoriesInterceptors = [
  {
    match: (req) => req.method === 'GET' && path(req) === '/api/categories',
    execute: async () => json(await store.listCategories()),
  },
  {
    match: (req) => req.method === 'GET' && path(req) === '/api/categories/details',
    execute: async () => json(await store.listCategoriesDetailed()),
  },
  {
    match: (req) => req.method === 'POST' && path(req) === '/api/categories',
    execute: guarded(async (req) => json(await store.insertCategory(await req.json()), 201)),
  },
  {
    match: (req) => req.method === 'PUT' && isItem(req),
    execute: guarded(async (req) => json(await store.updateCategory(nameOf(req), await req.json()))),
  },
  {
    match: (req) => req.method === 'DELETE' && isItem(req),
    execute: guarded(async (req) => json(await store.deleteCategory(nameOf(req)))),
  },
];
