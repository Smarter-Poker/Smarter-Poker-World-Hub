export const signatureDesigns = Object.freeze({
  'ace-of-ice': 'Ace Of Ice',
  'high-roller': 'High Roller',
  'royal-crest': 'Royal Crest',
});
export const isDesign = (key) => typeof key === 'string' && Object.hasOwn(signatureDesigns, key);
export const isEngraving = (value) => typeof value === 'string' && /^[A-Z0-9]{1,4}$/.test(value);
const isAmount = (n) => Number.isSafeInteger(n) && n >= 0;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isRequest = (id) =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
export function validSignatureOrder(order) {
  return (
    isObject(order) &&
    isRequest(order.requestId) &&
    isEngraving(order.engraving) &&
    isObject(order.cart) &&
    Object.keys(order.cart).length > 0 &&
    Object.entries(order.cart).every(([sku, cost]) => isDesign(sku) && isAmount(cost))
  );
}
export function validSignatureCatalog(data, account) {
  return (
    !!account &&
    data?.account === account &&
    typeof data.lifetime === 'boolean' &&
    isAmount(data.balance) &&
    isObject(data.prices) &&
    isObject(data.owned) &&
    Object.keys(signatureDesigns).every(
      (sku) => isAmount(data.prices[sku]) && (data.prices[sku] === 0) === data.lifetime
    ) &&
    Object.entries(data.owned).every(
      ([sku, item]) =>
        isDesign(sku) &&
        isRequest(item?.requestId) &&
        isEngraving(item.engraving) &&
        isAmount(item.paid)
    )
  );
}
export function confirmedSignatureOrder(data, account, order) {
  return (
    validSignatureCatalog(data, account) &&
    validSignatureOrder(order) &&
    data.requestId === order.requestId &&
    Object.entries(order.cart).every(
      ([sku, cost]) =>
        data.owned[sku]?.requestId === order.requestId &&
        data.owned[sku].paid === cost &&
        data.owned[sku].engraving === order.engraving
    )
  );
}
export const signaturePrice = (price) =>
  price === 0 ? '$0.00' : price.toLocaleString() + ' Diamonds';

export function pendingSignatureOrder(storage, account) {
  const raw = storage.getItem('signature-order:' + account);
  if (!raw) return null;
  try {
    const order = JSON.parse(raw);
    return validSignatureOrder(order) ? order : null;
  } catch {
    return null;
  }
}

export function clearSignatureIntent(storage, account, order) {
  if (pendingSignatureOrder(storage, account)?.requestId === order.requestId) {
    storage.removeItem('signature-order:' + account);
  }
}

export function signatureIntent(storage, account, cart, engraving, nextId) {
  const slot = 'signature-order:' + account;
  const saved = pendingSignatureOrder(storage, account);
  if (
    saved &&
    saved.engraving === engraving &&
    Object.keys(cart).length === Object.keys(saved.cart).length &&
    Object.entries(cart).every(([key, cost]) => saved.cart[key] === cost)
  )
    return saved;
  const order = { requestId: nextId(), cart, engraving };
  if (!validSignatureOrder(order)) throw Error('Invalid Cart');
  storage.setItem(slot, JSON.stringify(order));
  if (pendingSignatureOrder(storage, account)?.requestId !== order.requestId)
    throw Error('Unable To Record Order');
  return order;
}
