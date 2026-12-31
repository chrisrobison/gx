// Currency wallet and resource markets.
import { fmt, clampQ } from '../core/Quantity.js';

export class Wallet {
  constructor({ currency = 'credits', symbol = '$', symbolAfter = false, startingBalance = 0 } = {}, events) {
    this.currency = currency; this.symbol = symbol; this.after = symbolAfter;
    this.balance = startingBalance; this.events = events;
    this.ledger = { earned: {}, spent: {} }; this.totalEarned = 0; this.totalSpent = 0;
  }
  format(n) { return this.after ? `${fmt(n)}${this.symbol}` : `${this.symbol}${fmt(n)}`; }
  earn(amount, reason = 'other') {
    if (!(amount > 0)) return 0;
    this.balance = clampQ(this.balance + amount); this.totalEarned += amount;
    const k = String(reason).split(':')[0]; this.ledger.earned[k] = (this.ledger.earned[k] || 0) + amount;
    this.events?.emit('wallet:changed', { delta: amount, reason });
    return amount;
  }
  canAfford(amount) { return this.balance >= amount - 1e-9; }
  spend(amount, reason = 'other') {
    if (!(amount >= 0) || !this.canAfford(amount)) return false;
    this.balance = Math.max(0, this.balance - amount); this.totalSpent += amount;
    const k = String(reason).split(':')[0]; this.ledger.spent[k] = (this.ledger.spent[k] || 0) + amount;
    this.events?.emit('wallet:changed', { delta: -amount, reason });
    return true;
  }
  serialize() { return { balance: this.balance, earned: this.totalEarned, spent: this.totalSpent, ledger: this.ledger }; }
  restore(o) { this.balance = o.balance ?? 0; this.totalEarned = o.earned ?? 0; this.totalSpent = o.spent ?? 0; this.ledger = o.ledger ?? { earned: {}, spent: {} }; }
}

// A cost is { [currencyId]: n, [resourceId]: n }. Resources are paid from the storage inventory.
export function splitCost(cost = {}, wallet) {
  let money = 0; const res = {};
  for (const [k, v] of Object.entries(cost)) { if (k === wallet.currency) money += v; else res[k] = v; }
  return { money, res };
}
export function canPay(cost, wallet, storage) {
  const { money, res } = splitCost(cost, wallet);
  return wallet.canAfford(money) && storage.has(res);
}
export function pay(cost, wallet, storage, reason) {
  if (!canPay(cost, wallet, storage)) return false;
  const { money, res } = splitCost(cost, wallet);
  wallet.spend(money, reason); storage.take(res);
  return true;
}
export function formatCost(cost = {}, wallet, catalog) {
  return Object.entries(cost).map(([k, v]) => (k === wallet.currency ? wallet.format(v) : `${fmt(v)} ${catalog.name(k)}`)).join(' + ') || 'free';
}
