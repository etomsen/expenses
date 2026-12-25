<script>
  // Categories (categories.html): list grouped by supercategory, with an
  // add/edit modal. Renaming (or moving to another supercategory) keeps the
  // category's expenses in it; deleting moves them to the fallback "Непонятно".
  import * as categoriesApi from '../client/categories.api.js';
  import { onMount } from 'svelte';

  let list = $state([]);
  let loading = $state(true);
  let message = $state('');
  let showEdit = $state(false);
  let editing = $state(null); // the row being edited, null = adding
  let confirmDelete = $state(false);
  let busy = $state(false);
  let editMessage = $state('');
  let form = $state({ category: '', supercategory: '' });

  onMount(async () => {
    try {
      await reload();
    } catch (e) {
      console.error(e);
      message = 'Could not load categories';
    } finally {
      loading = false;
    }
  });

  async function reload() {
    list = await categoriesApi.details();
  }

  const groups = $derived.by(() => {
    const m = new Map();
    for (const c of list) {
      if (!m.has(c.supercategory)) m.set(c.supercategory, []);
      m.get(c.supercategory).push(c);
    }
    return [...m.entries()];
  });

  const supercategories = $derived([...new Set(list.map((c) => c.supercategory))].sort());

  function openAdd() {
    editing = null;
    form = { category: '', supercategory: '' };
    editMessage = '';
    confirmDelete = false;
    showEdit = true;
  }

  function openEdit(c) {
    if (c.fallback) return;
    editing = c;
    form = { category: c.category, supercategory: c.supercategory };
    editMessage = '';
    confirmDelete = false;
    showEdit = true;
  }

  const valid = $derived(
    !!form.category.trim() &&
      !!form.supercategory.trim() &&
      (!editing ||
        form.category.trim() !== editing.category ||
        form.supercategory.trim() !== editing.supercategory)
  );

  async function save() {
    if (!valid || busy) return;
    busy = true;
    editMessage = '';
    const data = { category: form.category.trim(), supercategory: form.supercategory.trim() };
    try {
      if (editing) await categoriesApi.update(editing.category, data);
      else await categoriesApi.create(data);
      await reload();
      showEdit = false;
      message = editing ? `Saved “${data.category}”.` : `Added “${data.category}”.`;
    } catch (e) {
      console.error(e);
      editMessage = 'Could not save: ' + e.message;
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!editing || busy) return;
    busy = true;
    editMessage = '';
    try {
      const r = await categoriesApi.remove(editing.category);
      await reload();
      showEdit = false;
      message =
        `Deleted “${editing.category}”` +
        (r.moved ? `, ${r.moved} expenses moved to “Непонятно”` : '') +
        (r.budgets ? `, ${r.budgets} budgets moved to “Непонятно”` : '') +
        '.';
    } catch (e) {
      console.error(e);
      editMessage = 'Could not delete: ' + e.message;
    } finally {
      busy = false;
      confirmDelete = false;
    }
  }
</script>

<main class="container">
  <h2>Categories</h2>
  <p><button onclick={openAdd}>Add category</button></p>
  {#if message}<p>{message}</p>{/if}

  {#if loading}
    <p aria-busy="true">Loading categories…</p>
  {:else if list.length === 0}
    <p>No categories yet.</p>
  {:else}
    {#each groups as [supercategory, items] (supercategory)}
      <table>
        <thead>
          <tr>
            <th scope="col">{supercategory}</th>
            <th scope="col" class="num">Expenses</th>
          </tr>
        </thead>
        <tbody>
          {#each items as c (c.category)}
            <tr>
              <td>
                {#if c.fallback}
                  {c.category} <small class="muted">(fallback)</small>
                {:else}
                  <a href="#" onclick={(e) => { e.preventDefault(); openEdit(c); }}>{c.category}</a>
                {/if}
              </td>
              <td class="num">{c.expenses}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/each}
  {/if}

  <dialog open={showEdit}>
    <article>
      <header>
        <button aria-label="Close" rel="prev" onclick={() => { if (!busy) showEdit = false; }}></button>
        <p><strong>{editing ? 'Edit category' : 'Add category'}</strong></p>
      </header>
      <label>
        Category
        <input type="text" bind:value={form.category} disabled={busy} />
      </label>
      <label>
        Supercategory
        <input type="text" list="supercategory-options" bind:value={form.supercategory} disabled={busy} />
        <datalist id="supercategory-options">
          {#each supercategories as sc}<option value={sc}></option>{/each}
        </datalist>
      </label>
      {#if editing}
        <p><small class="muted">
          {editing.expenses} expenses{editing.budgets ? `, ${editing.budgets} budgets` : ''} stay in this
          category when it's renamed. Deleting it moves them to “Непонятно”.
        </small></p>
      {/if}
      {#if confirmDelete}
        <p><strong>Delete “{editing.category}”?</strong> Its {editing.expenses} expenses will move to “Непонятно”.</p>
      {/if}
      {#if editMessage}<p>{editMessage}</p>{/if}
      <footer>
        {#if confirmDelete}
          <button class="secondary" onclick={() => (confirmDelete = false)} disabled={busy}>Cancel</button>
          <button class="contrast" onclick={remove} disabled={busy} aria-busy={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        {:else}
          {#if editing}
            <button class="contrast" onclick={() => (confirmDelete = true)} disabled={busy}>Delete</button>
          {/if}
          <button class="secondary" onclick={() => (showEdit = false)} disabled={busy}>Cancel</button>
          <button onclick={save} disabled={busy || !valid} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        {/if}
      </footer>
    </article>
  </dialog>
</main>

<style>
  .num { text-align: right; width: 7rem; }
  .muted { color: var(--pico-muted-color); }
</style>
