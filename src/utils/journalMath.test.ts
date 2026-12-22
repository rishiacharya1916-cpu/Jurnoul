import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAccountMetrics,
  createDefaultAccount,
  createInitialState,
  formatCurrencyValue,
  resetTradeNotes,
  resetTrades,
  syncTradesLength,
  toggleTradeStatus,
  validateBackupState,
} from './journalMath';

test('ACCOUNT 1 initial compounding matches recording values exactly', () => {
  const state = createInitialState();
  assert.equal(state.accounts.length, 2);

  const acc1 = state.accounts[0];
  const m = calculateAccountMetrics(acc1);

  assert.equal(m.startingCapitalInr, 400);
  assert.equal(m.currentBalanceInr, 400);
  assert.equal(m.netPlInr, 0);
  assert.equal(m.netPlPct, 0);
  assert.equal(m.wins, 0);
  assert.equal(m.losses, 0);
  assert.equal(m.tradesDone, 0);
  assert.equal(m.winRatePct, null);
  assert.equal(m.totalTrades, 15);

  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'INR', 92.38), '₹400.00');
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'USDT', 92.38, { approx: true }), '≈ 4.33 USDT');
  assert.equal(formatCurrencyValue(m.projectedFinalInr, 'INR', 92.38), '₹1,913.84');
  assert.equal(formatCurrencyValue(m.projectedFinalInr, 'USDT', 92.38, { approx: true }), '≈ 20.72 USDT');

  // Check key trade rows from the recording
  assert.equal(formatCurrencyValue(m.rows[0].startInr, 'INR', 92.38), '₹400.00');
  assert.equal(formatCurrencyValue(m.rows[0].tpInr, 'INR', 92.38), '₹60.00');
  assert.equal(formatCurrencyValue(m.rows[0].tpInr, 'USDT', 92.38, { approx: true }), '≈ 0.65 USDT');

  assert.equal(formatCurrencyValue(m.rows[1].startInr, 'INR', 92.38), '₹444.00');
  assert.equal(formatCurrencyValue(m.rows[1].tpInr, 'INR', 92.38), '₹66.60');

  assert.equal(formatCurrencyValue(m.rows[2].startInr, 'INR', 92.38), '₹492.84');
  assert.equal(formatCurrencyValue(m.rows[2].tpInr, 'INR', 92.38), '₹73.93');

  assert.equal(formatCurrencyValue(m.rows[9].startInr, 'INR', 92.38), '₹1,023.21');
  assert.equal(formatCurrencyValue(m.rows[9].tpInr, 'INR', 92.38), '₹153.48');

  assert.equal(formatCurrencyValue(m.rows[14].startInr, 'INR', 92.38), '₹1,724.18');
  assert.equal(formatCurrencyValue(m.rows[14].tpInr, 'INR', 92.38), '₹258.63');
  assert.equal(formatCurrencyValue(m.rows[14].tpInr, 'USDT', 92.38, { approx: true }), '≈ 2.80 USDT');
});

test('ACCOUNT 2 initial seed matches recording', () => {
  const state = createInitialState();
  const acc2 = state.accounts[1];
  const m = calculateAccountMetrics(acc2);

  assert.equal(acc2.name, 'ACCOUNT 2');
  assert.equal(m.totalTrades, 40);
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'INR', 92.38), '₹390.77');
  assert.equal(m.wins, 0);
  assert.equal(m.losses, 0);
});

test('toggling win and loss updates compounding balance, win rate, and unticks cleanly', () => {
  const acc = createDefaultAccount('Test', {
    startingCapital: 400,
    tradeCount: 3,
    profitPerWinPct: 11,
    lossPerFailPct: 11,
    tpTargetPct: 15,
  });

  // Mark trade 1 as win
  acc.trades = toggleTradeStatus(acc.trades, acc.trades[0].id, 'win');
  let m = calculateAccountMetrics(acc);
  assert.equal(m.wins, 1);
  assert.equal(m.losses, 0);
  assert.equal(m.tradesDone, 1);
  assert.equal(m.winRatePct, 100);
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'INR', 92.38), '₹444.00');
  assert.equal(formatCurrencyValue(m.netPlInr, 'INR', 92.38, { signed: true }), '+₹44.00');

  // Mark trade 2 as loss
  acc.trades = toggleTradeStatus(acc.trades, acc.trades[1].id, 'loss');
  m = calculateAccountMetrics(acc);
  assert.equal(m.wins, 1);
  assert.equal(m.losses, 1);
  assert.equal(m.winRatePct, 50);
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'INR', 92.38), '₹395.16');
  assert.equal(formatCurrencyValue(m.netPlInr, 'INR', 92.38, { signed: true }), '-₹4.84');
  // Projected final reflects real loss on trade 2 and projected win on trade 3
  assert.equal(formatCurrencyValue(m.projectedFinalInr, 'INR', 92.38), '₹438.63');

  // Untick trade 1 win back to pending
  acc.trades = toggleTradeStatus(acc.trades, acc.trades[0].id, 'win');
  m = calculateAccountMetrics(acc);
  assert.equal(m.tradesDone, 1);
  assert.equal(m.wins, 0);
  assert.equal(m.losses, 1);
  assert.equal(m.winRatePct, 0);
});

test('syncTradesLength preserves existing notes and ticks when resizing', () => {
  const acc = createDefaultAccount('Resize', { tradeCount: 3 });
  acc.trades[0].logic = 'Breakout';
  acc.trades[1].status = 'win';

  const grown = syncTradesLength(acc.trades, 5);
  assert.equal(grown.length, 5);
  assert.equal(grown[0].logic, 'Breakout');
  assert.equal(grown[1].status, 'win');
  assert.equal(grown[4].status, 'pending');

  const shrunk = syncTradesLength(grown, 2);
  assert.equal(shrunk.length, 2);
  assert.equal(shrunk[0].logic, 'Breakout');
});

test('USDT starting capital converts properly to INR', () => {
  const acc = createDefaultAccount('Crypto', {
    startingCapital: 10,
    capitalCurrency: 'USDT',
    tradeCount: 2,
    usdtInrRate: 90,
  });
  const m = calculateAccountMetrics(acc);
  assert.equal(m.startingCapitalInr, 900);
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'INR', 90), '₹900.00');
  assert.equal(formatCurrencyValue(m.currentBalanceInr, 'USDT', 90), '10.00 USDT');
});

test('validateBackupState accepts valid backup and rejects malformed payloads', () => {
  const state = createInitialState();
  const validated = validateBackupState(JSON.parse(JSON.stringify(state)));
  assert.ok(validated);
  assert.equal(validated.accounts.length, 2);
  assert.equal(validated.activeAccountId, 'acc_1');

  assert.equal(validateBackupState(null), null);
  assert.equal(validateBackupState({ accounts: [] }), null);
  assert.equal(validateBackupState({ accounts: [{ id: 123 }] }), null);
});

test('resetTrades clears ticks, logic, and mistakes together; resetTradeNotes keeps ticks', () => {
  const acc = createDefaultAccount('Sync', { tradeCount: 2 });
  acc.trades[0] = { id: 't1', status: 'win', logic: 'Breakout entry', mistake: 'Exited early' };
  acc.trades[1] = { id: 't2', status: 'loss', logic: 'Counter trend', mistake: 'No stop loss' };

  const notesOnly = resetTradeNotes(acc.trades);
  assert.equal(notesOnly[0].status, 'win');
  assert.equal(notesOnly[0].logic, '');
  assert.equal(notesOnly[0].mistake, '');
  assert.equal(notesOnly[1].status, 'loss');
  assert.equal(notesOnly[1].logic, '');

  const fullReset = resetTrades(acc.trades);
  assert.equal(fullReset[0].status, 'pending');
  assert.equal(fullReset[0].logic, '');
  assert.equal(fullReset[0].mistake, '');
  assert.equal(fullReset[1].status, 'pending');
  assert.equal(fullReset[1].logic, '');
  assert.equal(fullReset[1].mistake, '');
});
