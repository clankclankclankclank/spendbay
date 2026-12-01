// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const context = vm.createContext({Intl, console});
vm.runInContext(readFileSync(new URL('csv.js', root), 'utf8') + ';this.parseCsv=parseCsv;this.parseMoney=parseMoney;this.parseDate=parseDate;', context);
const {parseCsv, parseMoney} = context;
const sample = name => readFileSync(new URL(name, root), 'utf8');
const sum = rows => rows.reduce((total, row) => total + row.amount, 0);

test('signed-amount sample parses with categories and newest first', () => {
  const result = parseCsv(sample('sample.csv'));
  assert.equal(result.currency, 'INR');
  assert.equal(result.transactions.length, 8);
  assert.equal(result.transactions[0].date, '2026-11-09');
  assert.equal(result.transactions.at(-1).date, '2026-09-02');
});

test('bank statement with withdrawal and deposit columns uses debit/credit', () => {
  const result = parseCsv(sample('sample-bank.csv'));
  assert.equal(result.format, 'Debit / credit');
  assert.ok(result.transactions.some(row => row.amount > 0));
  assert.ok(result.transactions.some(row => row.amount < 0));
});

test('amount plus transaction type sample keeps credits positive and debits negative', () => {
  const result = parseCsv(sample('sample-wallet.csv'));
  assert.equal(result.currency, 'USD');
  const salary = result.transactions.find(row => row.description === 'October salary');
  const rent = result.transactions.find(row => row.description === 'Flat rent');
  assert.ok(salary.amount > 0);
  assert.ok(rent.amount < 0);
  assert.equal(sum(result.transactions), 292775); // $2,927.75 net in cents
});

test('investor sample reads currency from the header and keeps losses negative', () => {
  const result = parseCsv(sample('sample-investor.csv'));
  assert.equal(result.currency, 'USD');
  assert.ok(result.transactions.find(row => /semiconductor/.test(row.description)).amount < 0);
});

test('day-first dates are detected when a day is above 12', () => {
  const result = parseCsv('date,description,amount\n25/09/2026,Pay,100\n03/10/2026,Lunch,-5\n', 'USD');
  assert.deepEqual([...result.transactions.map(row => row.date)], ['2026-10-03', '2026-09-25']);
});

test('mixed day-first and month-first dates are rejected', () => {
  assert.throws(() => parseCsv('date,description,amount\n25/09/2026,A,1\n09/25/2026,B,2\n', 'USD'), /Mixed day-first/);
});

test('quoted descriptions with commas stay in one field', () => {
  const result = parseCsv('date,description,amount\n2026-10-01,"Rent, October",-900\n', 'USD');
  assert.equal(result.transactions[0].description, 'Rent, October');
});

test('a row with both a debit and a credit is an error that names the row', () => {
  assert.throws(() => parseCsv('date,description,debit,credit\n2026-10-01,Odd,5,5\n', 'USD'), /Transaction 1: enter either a debit or a credit/);
});

test('money parsing handles symbols, separators and negatives', () => {
  assert.equal(parseMoney('$1,234.50', 'USD'), 123450);
  assert.equal(parseMoney('-12', 'USD'), -1200);
  assert.equal(parseMoney('', 'USD'), null);
});
