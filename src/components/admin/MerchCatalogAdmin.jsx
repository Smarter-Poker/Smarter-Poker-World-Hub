import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import OperatorGlyph from './OperatorGlyph';
import styles from './MerchCatalogAdmin.module.css';

export const MERCH_PRINTFUL_BATCH_MAX_TASKS = 4;
export const MERCH_PRINTFUL_BATCH_MAX_GROUPS = 8;
export const MERCH_PRINTFUL_MIN_REQUEST_FLOOR_MS = 3200;

export function packPrintfulReconcileBatches(tasks, {
  maxTasks = MERCH_PRINTFUL_BATCH_MAX_TASKS,
  maxGroups = MERCH_PRINTFUL_BATCH_MAX_GROUPS,
} = {}) {
  const chunks = [];
  let current = [];
  let currentGroups = 0;
  for (const task of Array.isArray(tasks) ? tasks : []) {
    const groupCount = Array.isArray(task?.groups) ? task.groups.length : 0;
    if (groupCount <= 0) continue;
    if (
      current.length > 0
      && (current.length >= maxTasks || currentGroups + groupCount > maxGroups)
    ) {
      chunks.push(current);
      current = [];
      currentGroups = 0;
    }
    current.push(task);
    currentGroups += groupCount;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function hasLocalPrintfulMapping(metadata) {
  if (!metadata || typeof metadata !== 'object') return false;
  for (const source of [metadata.printful, metadata]) {
    if (!source || typeof source !== 'object') continue;
    const syncId = Number(source.sync_variant_id ?? source.syncVariantId);
    if (Number.isSafeInteger(syncId) && syncId > 0) return true;
    const extId = source.external_variant_id ?? source.externalVariantId;
    if (typeof extId === 'string' && extId.trim()) return true;
  }
  return false;
}

function shapeCatalogItemFulfillment(rawItem, printfulReady) {
  const metadata = rawItem?.metadata && typeof rawItem.metadata === 'object' ? rawItem.metadata : {};
  const variants = (Array.isArray(rawItem?.variants) ? rawItem.variants : []).map((v) => ({
    ...v,
    fulfillment_mapped: typeof v.fulfillment_mapped === 'boolean'
      ? v.fulfillment_mapped
      : hasLocalPrintfulMapping(v.metadata),
  }));
  if (variants.length > 0) {
    const linked = new Set(variants.map((v) => v.metadata?.printful_product_id));
    const productRefs = Object.values(metadata.printful_product_ids || {});
    const allRefsLinked = productRefs.every((id) => linked.has(id));
    const active = variants.filter((v) => v.is_active);
    const fulfillmentMapped = productRefs.length > 0
      ? (variants.every((v) => v.fulfillment_mapped) && allRefsLinked)
      : (active.length > 0 && active.every((v) => v.fulfillment_mapped));
    const fulfillmentReady = Boolean(
      rawItem.is_active
      && printfulReady
      && metadata.fulfillment_provider === 'printful'
      && active.length > 0
      && active.every((v) => v.fulfillment_mapped),
    );
    return {
      ...rawItem,
      metadata,
      variants,
      fulfillment_mapped: fulfillmentMapped,
      fulfillment_ready: fulfillmentReady,
    };
  }
  const requiresOption = rawItem?.has_variants === true;
  const itemMapped = !requiresOption && hasLocalPrintfulMapping(metadata);
  return {
    ...rawItem,
    metadata,
    variants: [],
    fulfillment_mapped: itemMapped,
    fulfillment_ready: Boolean(rawItem?.is_active && printfulReady && metadata.fulfillment_provider === 'printful' && itemMapped),
  };
}

function sortCatalogItems(items) {
  return [...items].sort((a, b) => (
    (Number(a.sort_order || 0) - Number(b.sort_order || 0))
    || String(a.name || '').localeCompare(String(b.name || ''))
  ));
}

function sortCatalogVariants(variants) {
  return [...variants].sort((a, b) => (
    (Number(a.sort_order || 0) - Number(b.sort_order || 0))
    || String(a.sku || '').localeCompare(String(b.sku || ''))
  ));
}

const Archive = props => <OperatorGlyph kind="archive" {...props} />;
const Box = props => <OperatorGlyph kind="box" {...props} />;
const Check = props => <OperatorGlyph kind="check" {...props} />;
const CircleAlert = props => <OperatorGlyph kind="alert" {...props} />;
const Eye = props => <OperatorGlyph kind="eye" {...props} />;
const Glasses = props => <OperatorGlyph kind="glasses" {...props} />;
const Layers3 = props => <OperatorGlyph kind="layers" {...props} />;
const PackagePlus = props => <OperatorGlyph kind="package-plus" {...props} />;
const RefreshCw = props => <OperatorGlyph kind="refresh" {...props} />;
const Save = props => <OperatorGlyph kind="save" {...props} />;
const Search = props => <OperatorGlyph kind="search" {...props} />;
const Shirt = props => <OperatorGlyph kind="shirt" {...props} />;
const Sparkles = props => <OperatorGlyph kind="spark" {...props} />;
const Tags = props => <OperatorGlyph kind="tag" {...props} />;
const Undo2 = props => <OperatorGlyph kind="undo" {...props} />;

const EMPTY_ITEM = {
  id: '', name: '', description: '', category: 'apparel', image_url: '',
  price_usd: '29.99', price_diamonds: '2999', sort_order: '0', stock: '',
  is_active: true, has_variants: false,
  metadata: {
    made_to_order: true, fulfillment_provider: 'printful', fulfillment_status: 'mapping_required',
    design_collection: 'Neural Steel', product_type: '', sync_variant_id: '', external_variant_id: '',
  },
};

const EMPTY_VARIANT = {
  sku: '', size: '', color: 'Black', stock: '50', sort_order: '10',
  price_usd: '', price_diamonds: '', is_active: true,
  metadata: { sync_variant_id: '', external_variant_id: '', fulfillment_status: 'mapping_required' },
};

function toForm(item) {
  const metadata = item?.metadata || {};
  return {
    id: item?.id || '',
    name: item?.name || '',
    description: item?.description || '',
    category: item?.category || 'accessories',
    image_url: item?.image_url || '',
    price_usd: item?.price_usd ?? '',
    price_diamonds: item?.price_diamonds ?? '',
    sort_order: item?.sort_order ?? 0,
    stock: item?.stock ?? '',
    is_active: item?.is_active !== false,
    has_variants: item?.has_variants === true,
    metadata: {
      made_to_order: metadata.made_to_order === true,
      fulfillment_provider: metadata.fulfillment_provider || '',
      fulfillment_status: metadata.fulfillment_status || '',
      design_collection: metadata.design_collection || '',
      product_type: metadata.product_type || '',
      sync_variant_id: metadata.sync_variant_id ?? '',
      external_variant_id: metadata.external_variant_id || '',
    },
  };
}

function statusLabel(item, printfulReady) {
  if (!item.is_active) return { tone: 'archived', label: 'Archived' };
  if (item.fulfillment_ready) return { tone: 'ready', label: 'Live And Ready' };
  if (item.fulfillment_mapped && !printfulReady) return { tone: 'warning', label: 'Provider Disabled' };
  if (item.metadata?.fulfillment_provider === 'provider_pending') return { tone: 'warning', label: 'Provider Required' };
  if (!item.fulfillment_mapped) return { tone: 'warning', label: 'Mapping Required' };
  return { tone: 'warning', label: 'Setup Required' };
}

function Input({ label, hint, className, ...props }) {
  return (
    <label className={`${styles.field}${className ? ` ${className}` : ''}`}>
      <span>{label}</span>
      <input {...props} />
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

function Select({ label, children, ...props }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <select {...props}>{children}</select>
    </label>
  );
}

function ProductThumbnail({ item, Icon }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [item.image_url]);

  if (!item.image_url || failed) return <Icon size={25} aria-hidden="true" />;
  return <img src={item.image_url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function VariantRow({ variant, busy, onSave, onArchive }) {
  const [draft, setDraft] = useState(() => ({
    id: variant.id,
    sku: variant.sku || '', size: variant.size || '', color: variant.color || '',
    stock: variant.stock ?? 0, sort_order: variant.sort_order ?? 0,
    price_usd: variant.price_usd ?? '', price_diamonds: variant.price_diamonds ?? '',
    is_active: variant.is_active !== false,
    metadata: {
      sync_variant_id: variant.metadata?.sync_variant_id ?? '',
      external_variant_id: variant.metadata?.external_variant_id || '',
      fulfillment_status: variant.metadata?.fulfillment_status || 'mapping_required',
    },
  }));

  useEffect(() => {
    setDraft({
      id: variant.id,
      sku: variant.sku || '', size: variant.size || '', color: variant.color || '',
      stock: variant.stock ?? 0, sort_order: variant.sort_order ?? 0,
      price_usd: variant.price_usd ?? '', price_diamonds: variant.price_diamonds ?? '',
      is_active: variant.is_active !== false,
      metadata: {
        sync_variant_id: variant.metadata?.sync_variant_id ?? '',
        external_variant_id: variant.metadata?.external_variant_id || '',
        fulfillment_status: variant.metadata?.fulfillment_status || 'mapping_required',
      },
    });
  }, [variant]);

  const set = (field, value) => setDraft(current => ({ ...current, [field]: value }));
  const setMeta = (field, value) => setDraft(current => ({
    ...current, metadata: { ...current.metadata, [field]: value },
  }));

  return (
    <div className={`${styles.variantRow} ${variant.is_active ? '' : styles.variantArchived}`}>
      <div className={styles.variantStatus}>
        <strong>{variant.sku}</strong>
        <span className={variant.fulfillment_mapped ? styles.mapped : styles.unmapped}>
          {variant.fulfillment_mapped ? 'Mapped' : 'Mapping Required'}
        </span>
      </div>
      <div className={styles.variantGrid}>
        <Input label="SKU" value={draft.sku} onChange={event => set('sku', event.target.value.toUpperCase())} />
        <Input label="Size" value={draft.size} onChange={event => set('size', event.target.value)} />
        <Input label="Color" value={draft.color} onChange={event => set('color', event.target.value)} />
        <Input label="Stock" type="number" min="0" value={draft.stock} onChange={event => set('stock', event.target.value)} />
        <Input label="USD Override" type="number" min="0.01" step="0.01" value={draft.price_usd} onChange={event => set('price_usd', event.target.value)} />
        <Input label="Sort Order" type="number" value={draft.sort_order} onChange={event => set('sort_order', event.target.value)} />
        <Input label="Printful Sync Variant ID" type="number" min="1" value={draft.metadata.sync_variant_id} onChange={event => setMeta('sync_variant_id', event.target.value)} />
        <Input label="External Variant ID" value={draft.metadata.external_variant_id} onChange={event => setMeta('external_variant_id', event.target.value)} />
      </div>
      <div className={styles.rowActions}>
        <button className={styles.secondaryButton} disabled={busy} onClick={() => onSave(draft)}>
          <Save size={15} /> Save Option
        </button>
        {variant.is_active ? (
          <button className={styles.archiveButton} disabled={busy} onClick={() => onArchive(variant)}>
            <Archive size={15} /> Archive Option
          </button>
        ) : (
          <button className={styles.secondaryButton} disabled={busy} onClick={() => onSave({ ...draft, is_active: true })}>
            <Undo2 size={15} /> Restore Option
          </button>
        )}
      </div>
    </div>
  );
}

export default function MerchCatalogAdmin({ authFetch }) {
  const [catalog, setCatalog] = useState({
    items: [], categories: [], providers: [], fulfillmentStatuses: [], printfulReady: false,
  });
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(() => ({ ...EMPTY_ITEM, metadata: { ...EMPTY_ITEM.metadata } }));
  const [creating, setCreating] = useState(false);
  const [newVariant, setNewVariant] = useState(() => ({ ...EMPTY_VARIANT, metadata: { ...EMPTY_VARIANT.metadata } }));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [visibility, setVisibility] = useState('all');
  const [notice, setNotice] = useState(null);
  const inFlightLoadRef = useRef(null);
  const lastWriteStartedAtRef = useRef(0);

  const load = useCallback(async ({ keepSelection = true } = {}) => {
    if (inFlightLoadRef.current) return inFlightLoadRef.current;
    const task = (async () => {
      setLoading(true);
      try {
        const body = await authFetch('/api/horses/merch-catalog-admin');
        const byId = new Map((body.items || []).map(item => [item.id, item]));
        let more = body.more;
        const ids = new Set((body.items || []).flatMap(i => i.variants.map(v => v.id)));
        for (let offset = 500; more; offset += 500) {
          const page = await authFetch('/api/horses/merch-catalog-admin?offset=' + offset);
          for (const option of page.options) {
            if (ids.has(option.id)) throw new Error('Catalog changed during loading. Refresh to continue.');
            ids.add(option.id);
            byId.get(option.item_id)?.variants.push(option);
          }
          more = page.more;
        }
        for (const item of byId.values()) {
          if (!item.variants.length) continue;
          const linked = new Set(item.variants.map(v => v.metadata?.printful_product_id));
          item.fulfillment_mapped = item.variants.every(v => v.fulfillment_mapped) &&
            Object.values(item.metadata?.printful_product_ids || {}).every(id => linked.has(id));
          const active = item.variants.filter(v => v.is_active);
          item.fulfillment_ready = Boolean(item.is_active && body.printfulReady &&
            item.metadata?.fulfillment_provider === 'printful' && active.length && active.every(v => v.fulfillment_mapped));
        }
        setCatalog({
          items: body.items || [], categories: body.categories || [], providers: body.providers || [],
          fulfillmentStatuses: body.fulfillmentStatuses || [], printfulReady: body.printfulReady === true,
        });
        const nextId = keepSelection && selectedId && (body.items || []).some(item => item.id === selectedId)
          ? selectedId
          : body.items?.[0]?.id || null;
        if (!creating) {
          setSelectedId(nextId);
          const next = (body.items || []).find(item => item.id === nextId);
          if (next) setForm(toForm(next));
        }
      } catch (error) {
        setNotice({ tone: 'error', message: error.message || 'Could Not Load The Merch Catalog' });
      } finally {
        setLoading(false);
      }
    })();
    inFlightLoadRef.current = task;
    try {
      return await task;
    } finally {
      if (inFlightLoadRef.current === task) inFlightLoadRef.current = null;
    }
  }, [authFetch, creating, selectedId]);

  useEffect(() => { load({ keepSelection: false }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = useMemo(
    () => catalog.items.find(item => item.id === selectedId) || null,
    [catalog.items, selectedId],
  );

  const filtered = useMemo(() => catalog.items.filter(item => {
    const haystack = `${item.name} ${item.id} ${item.description || ''}`.toLowerCase();
    if (query && !haystack.includes(query.toLowerCase())) return false;
    if (category !== 'all' && item.category !== category) return false;
    if (visibility === 'active' && !item.is_active) return false;
    if (visibility === 'archived' && item.is_active) return false;
    if (visibility === 'mapping' && item.fulfillment_mapped) return false;
    return true;
  }), [catalog.items, category, query, visibility]);

  const metrics = useMemo(() => ({
    total: catalog.items.length,
    active: catalog.items.filter(item => item.is_active).length,
    mapped: catalog.items.filter(item => item.fulfillment_mapped).length,
    ready: catalog.items.filter(item => item.fulfillment_ready).length,
  }), [catalog.items]);

  const reconcile = async () => {
    if (busy || loading) return;
    const tasks = [];
    for (const item of catalog.items) {
      if (item.is_active || !item.id.startsWith('graphic-')) continue;
      const refs = item.metadata?.printful_product_ids || {};
      const groups = Object.keys(refs);
      const seen = new Set(item.variants.map(v => v.metadata?.printful_product_id));
      for (let i = 0; i < groups.length; i += 4) {
        const batch = groups.slice(i, i + 4);
        tasks.push({ id: item.id, groups: batch, existing: batch.every(g => seen.has(refs[g])) });
      }
    }
    tasks.sort((a, b) => Number(a.existing) - Number(b.existing));
    const batches = packPrintfulReconcileBatches(tasks);
    setBusy(true);
    let verified = 0;
    let inserted = 0;
    let complete = 0;
    const failures = [];
    try {
      for (let idx = 0; idx < batches.length; idx += 1) {
        const chunk = batches[idx];
        const chunkGroupCount = chunk.reduce((sum, t) => sum + t.groups.length, 0);
        const minGap = Math.max(MERCH_PRINTFUL_MIN_REQUEST_FLOOR_MS, chunkGroupCount * 750);
        const sinceLast = Date.now() - lastWriteStartedAtRef.current;
        if (lastWriteStartedAtRef.current > 0 && sinceLast >= 0 && sinceLast < MERCH_PRINTFUL_MIN_REQUEST_FLOOR_MS) {
          await new Promise(resolve => setTimeout(resolve, MERCH_PRINTFUL_MIN_REQUEST_FLOOR_MS - sinceLast));
        }
        const started = Date.now();
        lastWriteStartedAtRef.current = started;
        const labelIds = chunk.map(t => t.id).join(', ');
        setNotice({ tone: 'info', message: `Checking Printful · ${labelIds} · ${complete} of ${tasks.length} batches verified · ${verified} options · ${failures.length} errors` });
        try {
          const result = await authFetch('/api/horses/merch-catalog-admin', {
            method: 'POST', timeoutMs: 30000,
            body: JSON.stringify({
              entity: 'printful_options',
              tasks: chunk.map(t => ({ item_id: t.id, groups: t.groups })),
            }),
          });
          verified += Number(result?.verified || 0);
          inserted += Number(result?.inserted || 0);
          if (Array.isArray(result?.results)) {
            for (const outcome of result.results) {
              if (outcome.ok === false) {
                failures.push(outcome.item_id + ' ' + (outcome.groups || []).join(', ') + ' - ' + (outcome.error || 'Failed'));
              } else {
                complete += 1;
              }
            }
          } else {
            complete += chunk.length;
          }
          if (failures.length >= 5) break;
        } catch (error) {
          failures.push(labelIds + ' - ' + error.message);
          if (!complete || failures.length >= 5 || error.status === 429) break;
        }
        if (idx < batches.length - 1) {
          // Enforce >= 3200ms start-to-start floor (mostCallsInWindow(3200, 60000) = 19/min < 24/min near-miss).
          await new Promise(resolve => setTimeout(resolve, Math.max(0, minGap - (Date.now() - started))));
        }
      }
      setNotice({ tone: failures.length ? 'error' : 'success',
        message: `Printful · ${complete} of ${tasks.length} batches verified · ${verified} options · ${inserted} new inactive mappings. ${failures.join(' · ')}` });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const selectItem = (item) => {
    setCreating(false);
    setSelectedId(item.id);
    setForm(toForm(item));
    setNotice(null);
  };

  const startCreate = () => {
    setCreating(true);
    setSelectedId(null);
    setForm({ ...EMPTY_ITEM, metadata: { ...EMPTY_ITEM.metadata }, sort_order: String((catalog.items.length + 1) * 10) });
    setNotice(null);
  };

  const set = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const setMeta = (field, value) => setForm(current => ({
    ...current, metadata: { ...current.metadata, [field]: value },
  }));

  const applyMutationPayload = useCallback((result) => {
    if (!result || typeof result !== 'object') return false;

    if (result.item && typeof result.item === 'object' && result.item.id) {
      let createdItem = null;
      setCatalog((prev) => {
        const existing = prev.items.find((it) => it.id === result.item.id);
        const shaped = shapeCatalogItemFulfillment(
          { ...existing, ...result.item, variants: existing?.variants || [] },
          prev.printfulReady,
        );
        createdItem = shaped;
        const without = prev.items.filter((it) => it.id !== shaped.id);
        return { ...prev, items: sortCatalogItems([...without, shaped]) };
      });
      if (createdItem) setForm(toForm(createdItem));
      return true;
    }

    if (result.variant && typeof result.variant === 'object' && result.variant.item_id) {
      let applied = false;
      setCatalog((prev) => {
        const idx = prev.items.findIndex((it) => it.id === result.variant.item_id);
        if (idx === -1) return prev;
        applied = true;
        const parent = prev.items[idx];
        const nextVariant = {
          ...result.variant,
          fulfillment_mapped: hasLocalPrintfulMapping(result.variant.metadata),
        };
        const nextVariants = sortCatalogVariants([
          ...(parent.variants || []).filter((v) => v.id !== nextVariant.id),
          nextVariant,
        ]);
        const nextHasVariants = typeof result.hasVariants === 'boolean'
          ? result.hasVariants
          : (parent.has_variants || nextVariants.length > 0);
        const updatedParent = shapeCatalogItemFulfillment(
          { ...parent, has_variants: nextHasVariants, variants: nextVariants },
          prev.printfulReady,
        );
        const nextItems = [...prev.items];
        nextItems[idx] = updatedParent;
        return { ...prev, items: nextItems };
      });
      return applied;
    }

    if (result.record && typeof result.record === 'object' && result.record.id) {
      if (result.record.item_id) {
        let applied = false;
        setCatalog((prev) => {
          const idx = prev.items.findIndex((it) => it.id === result.record.item_id);
          if (idx === -1) return prev;
          const parent = prev.items[idx];
          if (!(parent.variants || []).some((v) => v.id === result.record.id)) return prev;
          applied = true;
          const nextVariant = {
            ...result.record,
            fulfillment_mapped: hasLocalPrintfulMapping(result.record.metadata),
          };
          const nextVariants = sortCatalogVariants(
            (parent.variants || []).map((v) => (v.id === nextVariant.id ? nextVariant : v)),
          );
          const nextHasVariants = typeof result.hasVariants === 'boolean'
            ? result.hasVariants
            : parent.has_variants;
          const updatedParent = shapeCatalogItemFulfillment(
            { ...parent, has_variants: nextHasVariants, variants: nextVariants },
            prev.printfulReady,
          );
          const nextItems = [...prev.items];
          nextItems[idx] = updatedParent;
          return { ...prev, items: nextItems };
        });
        return applied;
      }

      let updatedItem = null;
      setCatalog((prev) => {
        const idx = prev.items.findIndex((it) => it.id === result.record.id);
        if (idx === -1) return prev;
        const existing = prev.items[idx];
        const shaped = shapeCatalogItemFulfillment(
          { ...existing, ...result.record, variants: existing.variants || [] },
          prev.printfulReady,
        );
        updatedItem = shaped;
        const nextItems = [...prev.items];
        nextItems[idx] = shaped;
        return { ...prev, items: sortCatalogItems(nextItems) };
      });
      if (updatedItem) {
        if (selectedId === updatedItem.id) setForm(toForm(updatedItem));
        return true;
      }
    }

    return false;
  }, [selectedId]);

  const mutate = async (url, options, successMessage) => {
    setBusy(true);
    setNotice(null);
    try {
      lastWriteStartedAtRef.current = Date.now();
      const result = await authFetch(url, options);
      setNotice({ tone: 'success', message: successMessage });
      if (!applyMutationPayload(result)) {
        await load();
      }
      return true;
    } catch (error) {
      setNotice({ tone: 'error', message: error.message || 'Catalog Update Failed' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveItem = async () => {
    const payload = { ...form, entity: 'item' };
    const success = await mutate('/api/horses/merch-catalog-admin', {
      method: creating ? 'POST' : 'PATCH', body: JSON.stringify(payload),
    }, creating ? 'Product Created And Added To The Catalog' : 'Product Changes Saved');
    if (success && creating) {
      setCreating(false);
      setSelectedId(form.id);
    }
  };

  const archiveItem = async () => {
    if (!selected) return;
    await mutate('/api/horses/merch-catalog-admin', {
      method: 'DELETE', body: JSON.stringify({ entity: 'item', id: selected.id }),
    }, 'Product Archived And Removed From The Public Store');
  };

  const restoreItem = async () => {
    if (!selected) return;
    await mutate('/api/horses/merch-catalog-admin', {
      method: 'PATCH', body: JSON.stringify({ entity: 'item', id: selected.id, is_active: true }),
    }, 'Product Restored To The Public Catalog');
  };

  const saveVariant = async draft => {
    await mutate('/api/horses/merch-catalog-admin', {
      method: 'PATCH', body: JSON.stringify({ ...draft, entity: 'variant' }),
    }, 'Product Option Saved');
  };

  const archiveVariant = async variant => {
    await mutate('/api/horses/merch-catalog-admin', {
      method: 'DELETE', body: JSON.stringify({ entity: 'variant', id: variant.id }),
    }, 'Product Option Archived');
  };

  const addVariant = async () => {
    if (!selected) return;
    const success = await mutate('/api/horses/merch-catalog-admin', {
      method: 'POST', body: JSON.stringify({ ...newVariant, entity: 'variant', item_id: selected.id }),
    }, 'Product Option Added');
    if (success) setNewVariant({ ...EMPTY_VARIANT, metadata: { ...EMPTY_VARIANT.metadata } });
  };

  const status = selected ? statusLabel(selected, catalog.printfulReady) : null;

  return (
    <section className={styles.shell} aria-labelledby="merch-catalog-title">
      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Neural Steel Commerce Control</p>
          <h2 id="merch-catalog-title">Merch Catalog</h2>
          <p>Manage Products, Prices, Artwork, Visibility, Stock, And Print-On-Demand Mappings.</p>
        </div>
        <div className={styles.heroActions}>
          <span className={`${styles.providerState} ${catalog.printfulReady ? styles.providerReady : styles.providerBlocked}`}>
            {catalog.printfulReady ? <Check size={15} /> : <CircleAlert size={15} />}
            {catalog.printfulReady ? 'Printful Enabled' : 'Printful Checkout Locked'}
          </span>
          <button className={styles.secondaryButton} onClick={() => load()} disabled={loading || busy}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button className={styles.secondaryButton} onClick={reconcile} disabled={loading || busy || !catalog.items.length}
            title="Read linked Printful products and save missing sizes as inactive options. Leaves prices, billing and visibility unchanged.">
            Verify Printful Options
          </button>
          <button className={styles.primaryButton} onClick={startCreate} disabled={busy}>
            <PackagePlus size={16} /> Add Product
          </button>
        </div>
      </header>

      <div className={styles.metrics}>
        <div><Box size={18} /><strong>{metrics.total}</strong><span>Total Products</span></div>
        <div><Eye size={18} /><strong>{metrics.active}</strong><span>Visible Products</span></div>
        <div><Tags size={18} /><strong>{metrics.mapped}</strong><span>Fully Mapped</span></div>
        <div><Sparkles size={18} /><strong>{metrics.ready}</strong><span>Checkout Ready</span></div>
      </div>

      {notice ? (
        <div role="status" className={`${styles.notice} ${notice.tone === 'error' ? styles.noticeError : styles.noticeSuccess}`}>
          {notice.tone === 'error' ? <CircleAlert size={16} /> : <Check size={16} />}{notice.message}
        </div>
      ) : null}

      <div className={styles.workspace}>
        <aside className={styles.catalogRail} aria-label="Merchandise Products">
          <div className={styles.filters}>
            <label className={styles.searchBox}>
              <Search size={16} />
              <input type="search" placeholder="Search Products" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); setQuery(''); } }} />
            </label>
            <select aria-label="Filter By Category" value={category} onChange={event => setCategory(event.target.value)}>
              <option value="all">All Categories</option>
              {catalog.categories.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
            </select>
            <select aria-label="Filter By Status" value={visibility} onChange={event => setVisibility(event.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Visible</option>
              <option value="archived">Archived</option>
              <option value="mapping">Mapping Required</option>
            </select>
          </div>

          <div className={styles.productList}>
            {loading ? <div className={styles.loading}><RefreshCw size={18} /> Loading Catalog</div> : null}
            {!loading && filtered.length === 0 ? <div className={styles.empty}>No Products Match These Filters.</div> : null}
            {filtered.map(item => {
              const itemStatus = statusLabel(item, catalog.printfulReady);
              const ProductIcon = item.category === 'apparel' || item.category === 'headwear' ? Shirt
                : item.category === 'eyewear' ? Glasses : Layers3;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.productCard} ${selectedId === item.id && !creating ? styles.productCardActive : ''}`}
                  onClick={() => selectItem(item)}
                >
                  <div className={styles.productImage}>
                    <ProductThumbnail item={item} Icon={ProductIcon} />
                  </div>
                  <div className={styles.productSummary}>
                    <strong>{item.name}</strong>
                    <span>{item.id}</span>
                    <small className={styles[itemStatus.tone]}>{itemStatus.label}</small>
                  </div>
                  <b>${Number(item.price_usd || 0).toFixed(2)}</b>
                </button>
              );
            })}
          </div>
        </aside>

        <div className={styles.editor}>
          <div className={styles.editorHeader}>
            <div>
              <p className={styles.eyebrow}>{creating ? 'New Catalog Record' : 'Product Spec Plate'}</p>
              <h3>{creating ? 'Add Product' : selected?.name || 'Select A Product'}</h3>
            </div>
            {status ? <span className={`${styles.statusBadge} ${styles[status.tone]}`}>{status.label}</span> : null}
          </div>

          {(creating || selected) ? (
            <>
              <div className={styles.formSection}>
                <h4>Product Identity</h4>
                <div className={styles.formGrid}>
                  <Input label="Product ID" value={form.id} disabled={!creating} onChange={event => set('id', event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} hint="Stable Lowercase Slug" />
                  <Input label="Product Name" value={form.name} onChange={event => set('name', event.target.value)} />
                  <Select label="Category" value={form.category} onChange={event => set('category', event.target.value)}>
                    {catalog.categories.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
                  </Select>
                  <Input label="Product Type" value={form.metadata.product_type} onChange={event => setMeta('product_type', event.target.value)} placeholder="Hoodie, Tee, Sunglasses" />
                  <label className={`${styles.field} ${styles.fullField}`}>
                    <span>Description</span>
                    <textarea rows="3" value={form.description} onChange={event => set('description', event.target.value)} />
                  </label>
                  <Input className={styles.fullField} label="Image URL" value={form.image_url} onChange={event => set('image_url', event.target.value)} hint="Use /images/merch/... Or An HTTPS Asset" />
                </div>
              </div>

              <div className={styles.formSection}>
                <h4>Pricing And Visibility</h4>
                <div className={styles.formGrid}>
                  <Input label="USD Price" type="number" min="0.01" step="0.01" value={form.price_usd} onChange={event => set('price_usd', event.target.value)} />
                  <Input label="Diamond Price" type="number" min="1" value={form.price_diamonds} onChange={event => set('price_diamonds', event.target.value)} />
                  <Input label="Sort Order" type="number" value={form.sort_order} onChange={event => set('sort_order', event.target.value)} />
                  <Input label="Stock" type="number" min="0" value={form.stock} onChange={event => set('stock', event.target.value)} hint="Blank Means Made To Order" />
                  <label className={styles.checkField}><input type="checkbox" checked={form.is_active} onChange={event => set('is_active', event.target.checked)} /> Visible In Store</label>
                  <label className={styles.checkField}><input type="checkbox" checked={form.metadata.made_to_order} onChange={event => setMeta('made_to_order', event.target.checked)} /> Made To Order</label>
                </div>
              </div>

              <div className={styles.formSection}>
                <h4>Fulfillment Wiring</h4>
                <p className={styles.sectionNote}>Checkout Stays Locked Until The Item Or Every Active Option Has An Exact Provider Mapping.</p>
                <div className={styles.formGrid}>
                  <Select label="Fulfillment Provider" value={form.metadata.fulfillment_provider} onChange={event => setMeta('fulfillment_provider', event.target.value)}>
                    <option value="">No Provider</option>
                    {catalog.providers.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
                  </Select>
                  <Input label="Collection" value={form.metadata.design_collection} onChange={event => setMeta('design_collection', event.target.value)} />
                  <Input label="Item-Level Printful Sync ID" type="number" min="1" value={form.metadata.sync_variant_id} onChange={event => setMeta('sync_variant_id', event.target.value)} hint="Use Only For Products Without Options" />
                  <Input label="External Variant ID" value={form.metadata.external_variant_id} onChange={event => setMeta('external_variant_id', event.target.value)} />
                </div>
              </div>

              <div className={styles.editorActions}>
                <button className={styles.primaryButton} disabled={busy} onClick={saveItem}>
                  <Save size={16} /> {busy ? 'Saving Changes' : creating ? 'Create Product' : 'Save Product'}
                </button>
                {!creating && selected?.is_active ? (
                  <button className={styles.archiveButton} disabled={busy} onClick={archiveItem}><Archive size={16} /> Archive Product</button>
                ) : null}
                {!creating && selected && !selected.is_active ? (
                  <button className={styles.secondaryButton} disabled={busy} onClick={restoreItem}><Undo2 size={16} /> Restore Product</button>
                ) : null}
              </div>

              {!creating && selected ? (
                <div className={styles.formSection}>
                  <div className={styles.sectionHeader}>
                    <div><h4>Product Options</h4><p className={styles.sectionNote}>Sizes, Colors, Stock, Price Overrides, And Exact Printful Variant IDs.</p></div>
                    <span>{selected.variants?.length || 0} Options</span>
                  </div>
                  <div className={styles.variantList}>
                    {(selected.variants || []).map(variant => (
                      <VariantRow key={variant.id} variant={variant} busy={busy} onSave={saveVariant} onArchive={archiveVariant} />
                    ))}
                  </div>

                  <div className={styles.newVariant}>
                    <h5>Add Product Option</h5>
                    <div className={styles.variantGrid}>
                      <Input label="SKU" value={newVariant.sku} onChange={event => setNewVariant(current => ({ ...current, sku: event.target.value.toUpperCase() }))} />
                      <Input label="Size" value={newVariant.size} onChange={event => setNewVariant(current => ({ ...current, size: event.target.value }))} />
                      <Input label="Color" value={newVariant.color} onChange={event => setNewVariant(current => ({ ...current, color: event.target.value }))} />
                      <Input label="Stock" type="number" min="0" value={newVariant.stock} onChange={event => setNewVariant(current => ({ ...current, stock: event.target.value }))} />
                      <Input label="Sort Order" type="number" value={newVariant.sort_order} onChange={event => setNewVariant(current => ({ ...current, sort_order: event.target.value }))} />
                      <Input label="Printful Sync Variant ID" type="number" min="1" value={newVariant.metadata.sync_variant_id} onChange={event => setNewVariant(current => ({ ...current, metadata: { ...current.metadata, sync_variant_id: event.target.value } }))} />
                    </div>
                    <button className={styles.secondaryButton} disabled={busy || !newVariant.sku} onClick={addVariant}><PackagePlus size={15} /> Add Option</button>
                  </div>
                </div>
              ) : null}
            </>
          ) : <div className={styles.emptyEditor}><Box size={34} /><p>Select A Product Or Add A New One.</p></div>}
        </div>
      </div>
    </section>
  );
}
