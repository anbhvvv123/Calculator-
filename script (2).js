// Elements
const $ = (id) => document.getElementById(id);
const resultEl = $('result');
const expressionEl = $('expression');
const keys = $('keys');
const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' };

// State
let current = '0';      // number on screen
let previous = null;    // first number of the calculation
let operator = null;    // + - * /
let waiting = false;    // operator pressed, second number not entered yet
let replace = false;    // next digit starts a new number
let error = '';
let history = load('calc-history', []);
if (!Array.isArray(history)) history = [];

// Storage can be blocked in some browsers, so wrap it
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// Add thousands separators
function format(value) {
  if (value.includes('e')) return value;
  const [whole, decimals] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals === undefined ? grouped : grouped + '.' + decimals;
}
// Round away floating-point noise (0.1 + 0.2 = 0.3)
const clean = (n) => String(Number(n.toPrecision(12)));

function render() {
  resultEl.textContent = error || format(current);
  resultEl.classList.toggle('error', Boolean(error));
  resultEl.classList.toggle('long', !error && current.length > 9);
  if (operator) expressionEl.textContent = `${format(String(previous))} ${symbols[operator]}`;
  keys.querySelectorAll('[data-op]').forEach((button) => {
    button.classList.toggle('active', waiting && button.dataset.op === operator);
  });
}

function clearAll() {
  current = '0';
  previous = operator = null;
  waiting = replace = false;
  error = '';
  expressionEl.textContent = '';
}

// Call before typing a new number
function startNumber(value) {
  if (!operator) expressionEl.textContent = '';
  current = value;
  waiting = replace = false;
}

function inputDigit(digit) {
  if (error) clearAll();
  if (waiting || replace) startNumber(digit);
  else if (current === '0') current = digit;
  else if (current === '-0') current = '-' + digit;
  else if (current.replace(/\D/g, '').length < 15) current += digit;
}

function inputDecimal() {
  if (error) clearAll();
  if (waiting || replace) startNumber('0.');
  else if (!current.includes('.')) current += '.';
}

// Returns the answer as a string, or null if it is invalid
function calculate(a, b, op) {
  if (op === '/' && b === 0) {
    error = 'Can’t divide by zero';
    return null;
  }
  const answer = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[op];
  if (!Number.isFinite(answer)) {
    error = 'Number is too large';
    return null;
  }
  return clean(answer);
}

function chooseOperator(op) {
  if (error) return;
  if (operator && !waiting) {   // chain: 2 + 3 × ...
    const answer = calculate(previous, Number(current), operator);
    if (answer === null) return;
    current = answer;
  }
  previous = Number(current);
  operator = op;
  waiting = true;
  replace = false;
}

function equals() {
  if (error || !operator) return;
  const second = Number(current);
  const answer = calculate(previous, second, operator);
  const text = `${format(String(previous))} ${symbols[operator]} ${format(String(second))} =`;
  operator = previous = null;
  waiting = false;
  replace = true;
  expressionEl.textContent = text;
  if (answer === null) return;
  current = answer;
  history = [{ text, result: answer }, ...history].slice(0, 30);
  save('calc-history', history);
  renderHistory();
}

// 200 + 10% means 200 + 20. Otherwise % divides by 100.
function percent() {
  if (error) return;
  let value = Number(current) / 100;
  if (operator === '+' || operator === '-') value *= previous;
  if (!operator) expressionEl.textContent = '';
  current = clean(value);
  waiting = false;
  replace = true;
}

function toggleSign() {
  if (error) return;
  if (waiting) startNumber('-0');
  else current = current.startsWith('-') ? current.slice(1) : '-' + current;
}

function deleteDigit() {
  if (error) return clearAll();
  if (waiting || replace) return;   // don't edit a finished answer
  current = current.slice(0, -1);
  if (current === '' || current === '-') current = '0';
}

const actions = {
  clear: clearAll, delete: deleteDigit, percent, equals,
  sign: toggleSign, decimal: inputDecimal,
};

// Buttons
keys.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { digit, op, action } = button.dataset;
  if (digit) inputDigit(digit);
  else if (op) chooseOperator(op);
  else actions[action]();
  render();
});
// Stops a mouse click from keeping focus, so Enter still means "="
keys.addEventListener('mousedown', (event) => event.preventDefault());

// Keyboard
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key;
  // Let Enter activate whichever button has keyboard focus
  if (key === 'Enter' && event.target.closest('button')) return;
  let selector;
  if (/^\d$/.test(key)) selector = `[data-digit="${key}"]`;
  else if (key in symbols) selector = `[data-op="${key}"]`;
  else {
    const action = { Enter: 'equals', '=': 'equals', Backspace: 'delete',
      Escape: 'clear', Delete: 'clear', '%': 'percent', '.': 'decimal', n: 'sign' }[key];
    if (action) selector = `[data-action="${action}"]`;
  }
  if (!selector) return;
  event.preventDefault();
  const button = keys.querySelector(selector);
  button.click();
  button.classList.add('pressed');
  setTimeout(() => button.classList.remove('pressed'), 100);
});

// History
function renderHistory() {
  $('empty').hidden = history.length > 0;
  $('history').replaceChildren(...history.map((item) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    const small = document.createElement('small');
    button.type = 'button';
    small.textContent = item.text;
    button.append(small, format(item.result));
    button.addEventListener('click', () => {   // reuse an old answer
      if (error) clearAll();
      startNumber(item.result);
      replace = true;
      render();
    });
    li.append(button);
    return li;
  }));
}
$('clear-history').addEventListener('click', () => {
  history = [];
  save('calc-history', history);
  renderHistory();
});

// Copy
$('copy').addEventListener('click', async () => {
  if (error) return;
  let message = 'Copied';
  try { await navigator.clipboard.writeText(current); }
  catch { message = 'Copy failed'; }
  $('copy').textContent = message;
  setTimeout(() => { $('copy').textContent = 'Copy result'; }, 1500);
});

// Theme
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
}
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  save('calc-theme', next);
});

setTheme(load('calc-theme', 'dark'));
renderHistory();
render();
