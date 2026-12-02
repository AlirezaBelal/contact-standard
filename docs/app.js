const sample = [
  { first: "کاربر", last: "نمونه", phones: ["۰۹۱۲۰۰۰۰۰۰۱", "+989120000001"] },
  { first: "Synthetic", last: "International", phones: ["+989300000002", "09120000003"] },
  { first: "", last: "", phones: ["09880000004", ""] },
  { first: "Synthetic", last: "Rejected", phones: ["invalid", "02100000000"] },
  { first: "Synthetic", last: "Shared number", phones: ["09120000001", ""] }
];
const digitMap = new Map([..."۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩"].map((digit, index) => [digit, String(index % 10)]));
const operatorPriority = ["MCI", "Irancell", "Rightel"];
const MAX_CSV_BYTES = 1_048_576;
const MAX_CSV_ROWS = 1_000;

function normalizePhone(value) {
  let raw = String(value ?? "");
  if ([...raw].length > 64) return null;
  raw = [...raw].map(char => digitMap.get(char) ?? char).join("").replace(/^ +| +$/g, "");
  if (!raw.trim() || /[^0-9+ ().-]/.test(raw) || (raw.match(/\+/g) || []).length > 1 || (raw.includes("+") && !raw.startsWith("+"))) return null;
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && !digits.startsWith("98")) return null;
  if (digits.startsWith("0098")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("98")) digits = `0${digits.slice(2)}`;
  else if (digits.length === 10 && digits.startsWith("9")) digits = `0${digits}`;
  return /^09\d{9}$/.test(digits) ? digits : null;
}

function operatorFor(phone) {
  if (/^(?:091\d{8}|099[012]\d{7})$/.test(phone)) return "MCI";
  if (/^(?:093[035-9]\d{7}|090[0-5]\d{7})$/.test(phone)) return "Irancell";
  if (/^092[0-3]\d{7}$/.test(phone)) return "Rightel";
  return "Other/Unknown";
}

class CsvInputError extends Error {
  constructor(code, row) {
    super(code);
    this.code = code;
    this.row = row;
  }
}

function parseCsvRows(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).length > MAX_CSV_BYTES) throw new CsvInputError("size");
  const input = text.replace(/^\uFEFF/, "");
  if (!input.trim()) throw new CsvInputError("empty");
  const rows = [];
  let row = [], cell = "", quoted = false, afterQuote = false, atCellStart = true;
  const pushRow = () => {
    row.push(cell);
    if (row.length > 1 || cell !== "" || !atCellStart) rows.push(row);
    row = []; cell = ""; afterQuote = false; atCellStart = true;
    if (rows.length > MAX_CSV_ROWS + 1) throw new CsvInputError("rows");
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else cell += char;
      continue;
    }
    if (afterQuote && char !== "," && char !== "\n" && char !== "\r") throw new CsvInputError("quote");
    if (char === '"') {
      if (!atCellStart) throw new CsvInputError("quote");
      quoted = true; atCellStart = false;
    } else if (char === ",") {
      row.push(cell); cell = ""; afterQuote = false; atCellStart = true;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      pushRow();
    } else { cell += char; atCellStart = false; }
  }
  if (quoted) throw new CsvInputError("quote");
  if (cell !== "" || row.length) pushRow();
  if (rows.length < 2) throw new CsvInputError("missing-rows");
  return rows;
}

function parseCsvContacts(text) {
  const rows = parseCsvRows(text);
  const headers = rows.shift();
  if (new Set(headers).size !== headers.length) throw new CsvInputError("duplicate-header");
  const required = ["First Name", "Last Name", "Phone 1 - Value"];
  if (required.some(name => !headers.includes(name))) throw new CsvInputError("missing-header");
  const phoneColumns = [1, 2, 3, 4].map(index => headers.indexOf(`Phone ${index} - Value`));
  return rows.map((values, rowIndex) => {
    if (values.length !== headers.length) throw new CsvInputError("row-width", rowIndex + 1);
    const valueFor = name => { const index = headers.indexOf(name); return index < 0 ? "" : (values[index] ?? ""); };
    return {
      first: valueFor("First Name"),
      last: valueFor("Last Name"),
      phones: phoneColumns.filter(index => index >= 0).map(index => values[index] ?? "")
    };
  });
}

// Match Python str.strip whitespace for core parity (JS trim treats BOM differently).
const pythonStrip = value => String(value ?? "").replace(/^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu, "");

function processContacts(records) {
  const selected = [], stats = { inputRows: records.length, outputRows: 0, invalidPhoneValues: 0, duplicateNumbersWithinRows: 0, rowsWithMultipleCandidates: 0, repeatedSelectedNumbers: 0, rowsWithoutNames: 0, selectedOperators: {} }, seenSelected = new Set();
  const outcomes = [];
  records.forEach((record, sourceIndex) => {
    const candidates = [], seenInRow = new Set();
    let invalid = 0, duplicates = 0;
    for (const raw of (record.phones || []).slice(0, 4)) {
      if (raw == null || !pythonStrip(raw)) continue;
      const normalized = normalizePhone(raw);
      if (!normalized) { stats.invalidPhoneValues++; invalid++; continue; }
      if (seenInRow.has(normalized)) { stats.duplicateNumbersWithinRows++; duplicates++; continue; }
      seenInRow.add(normalized); candidates.push({ number: normalized, operator: operatorFor(normalized) });
    }
    if (candidates.length > 1) stats.rowsWithMultipleCandidates++;
    candidates.sort((a, b) => { const ai = operatorPriority.indexOf(a.operator), bi = operatorPriority.indexOf(b.operator); return (ai < 0 ? 3 : ai) - (bi < 0 ? 3 : bi); });
    const chosen = candidates[0];
    const unnamed = ![record.first, record.last].some(name => pythonStrip(name));
    const shared = chosen ? seenSelected.has(chosen.number) : false;
    const reasons = [];
    if (!chosen) reasons.push("no-mobile");
    if (invalid) reasons.push("invalid");
    if (candidates.length > 1) reasons.push("multiple");
    if (shared) reasons.push("shared");
    if (chosen && unnamed) reasons.push("unnamed");
    if (chosen?.operator === "Other/Unknown") reasons.push("unknown");
    outcomes.push({ sourceIndex, reasons, invalid, duplicates, review: reasons.length > 0 });
    if (!chosen) return;
    if (shared) stats.repeatedSelectedNumbers++;
    seenSelected.add(chosen.number); stats.outputRows++;
    stats.selectedOperators[chosen.operator] = (stats.selectedOperators[chosen.operator] || 0) + 1;
    if (unnamed) stats.rowsWithoutNames++;
    selected.push({ first: pythonStrip(record.first), last: pythonStrip(record.last), phone: chosen.number, operator: chosen.operator, review: reasons.length > 0, sourceIndex });
  });
  stats.reviewRows = outcomes.filter(row => row.review).length;
  stats.rejectedRows = stats.inputRows - stats.outputRows;
  return { selected, stats, outcomes };
}

function csvEscape(value) {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildOutputCsv(selected) {
  const lines = [["first_name", "last_name", "selected_phone", "mobile_operator"].join(",")];
  for (const row of selected) lines.push([row.first, row.last, row.phone, row.operator].map(csvEscape).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

if (typeof module !== "undefined") module.exports = { normalizePhone, operatorFor, processContacts, parseCsvRows, parseCsvContacts, buildOutputCsv, sample };

if (typeof document !== "undefined") {
  const $ = id => document.getElementById(id);
  const fileInput = $("contact-file"), runFile = $("run-file"), exportButton = $("export"), view = $("view");
  const metricKeys = { input: "inputRows", output: "outputRows", rejected: "rejectedRows", invalid: "invalidPhoneValues", duplicates: "duplicateNumbersWithinRows", shared: "repeatedSelectedNumbers", review: "reviewRows" };
  const reasons = { "no-mobile": "بدون شماره معتبر", invalid: "مقدار نامعتبر", multiple: "چند گزینه معتبر", shared: "رخداد بعدیِ شمارهٔ مشترک", unnamed: "بدون نام", unknown: "گروه پیش‌شماره نامشخص" };
  const count = new Intl.NumberFormat("fa-IR");
  const inputErrors = {
    "multiple-files": "هر بار فقط یک فایل CSV انتخاب کنید.",
    size: "فایلی با حجم حداکثر ۱ مِبی‌بایت انتخاب کنید.",
    empty: "فایل خالی است. یک CSV دارای سرستون و داده انتخاب کنید.",
    rows: "این فایل بیش از ۱٬۰۰۰ ردیف دارد. آن را به چند فایل کوچک‌تر تقسیم کنید.",
    quote: "علامت نقل‌قول در CSV درست بسته یا جدا نشده است. فایل را دوباره به‌صورت CSV ذخیره کنید.",
    "missing-rows": "فایل باید یک ردیف سرستون و دست‌کم یک ردیف مخاطب داشته باشد.",
    "duplicate-header": "نام یک یا چند ستون تکراری است. برای هر ستون یک نام یکتا بگذارید.",
    "missing-header": "ستون‌های ‎First Name‎، ‎Last Name‎ و ‎Phone 1 - Value‎ باید در سرستون باشند.",
    read: "فایل خوانده نشد. دوباره آن را انتخاب کنید یا نسخهٔ دیگری را امتحان کنید.",
    encoding: "قالب نویسه‌های فایل معتبر نیست. CSV را با UTF-8 ذخیره کنید و دوباره امتحان کنید."
  };
  const PAGE_SIZE = 25;
  let records = null, result = null, page = 0, generation = 0;
  const status = text => { $("status").textContent = text; };
  const cell = (tr, text, cls, dir) => { const td = document.createElement("td"); td.setAttribute("role", "cell"); td.textContent = text; if (cls) td.className = cls; td.dir = dir || "auto"; tr.append(td); };
  const name = record => [record.first, record.last].filter(Boolean).join(" ") || "بدون نام";
  function clear(keepInput = false) {
    generation++; records = null; result = null; page = 0;
    if (!keepInput) fileInput.value = "";
    if (!keepInput) $("file-name").textContent = "فایلی انتخاب نشده است";
    $("review").hidden = true;
    runFile.disabled = true; exportButton.disabled = true; view.disabled = true; view.value = "all";
    $("file-error").hidden = true; $("file-error").textContent = ""; fileInput.removeAttribute("aria-invalid");
    $("source-rows").replaceChildren(); $("result-rows").replaceChildren();
    for (const id of Object.keys(metricKeys)) $("metric-" + id).textContent = "—";
    $("empty").hidden = false; $("empty").textContent = "فایل مجاز خود را انتخاب کنید یا نمونه ساختگی را امتحان کنید.";
    $("row-count").textContent = "هنوز داده‌ای پردازش نشده است.";
    $("previous").disabled = true; $("next").disabled = true;
    $("workspace").setAttribute("aria-busy", "false");
  }
  function render() {
    if (!result || !records) return;
    const selectedByIndex = new Map(result.selected.map(row => [row.sourceIndex, row]));
    const shown = result.outcomes.filter(row => view.value === "all" || (view.value === "accepted" ? selectedByIndex.has(row.sourceIndex) : view.value === "rejected" ? !selectedByIndex.has(row.sourceIndex) : row.review));
    page = Math.max(0, Math.min(page, Math.ceil(shown.length / PAGE_SIZE) - 1));
    const visible = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    $("source-rows").replaceChildren(); $("result-rows").replaceChildren();
    for (const outcome of visible) {
      const record = records[outcome.sourceIndex], selected = selectedByIndex.get(outcome.sourceIndex);
      const source = document.createElement("tr"), after = document.createElement("tr");
      after.setAttribute("role", "row");
      cell(source, count.format(outcome.sourceIndex + 1)); cell(source, name(record)); cell(source, record.phones.filter(Boolean).join(" · ") || "—", "phone-values", "ltr");
      cell(after, count.format(outcome.sourceIndex + 1)); cell(after, name(record)); cell(after, selected?.phone || "—", "phone-values", "ltr"); cell(after, selected?.operator === "Other/Unknown" ? "نامشخص" : selected?.operator || "—", "operator");
      cell(after, selected ? "پذیرفته" : "رد شده", selected ? "accepted" : "rejected");
      cell(after, outcome.reasons.map(reason => reasons[reason]).join("؛ ") || "بدون هشدار", selected && outcome.review ? "warning" : "");
      $("source-rows").append(source); $("result-rows").append(after);
    }
    $("result-table").hidden = shown.length === 0;
    $("source-details").hidden = shown.length === 0;
    $("empty").hidden = shown.length > 0; $("empty").textContent = "در این فیلتر ردیفی وجود ندارد. فیلتر دیگری انتخاب کنید.";
    $("row-count").textContent = `${count.format(shown.length)} ردیف در این فیلتر · صفحه ${count.format(page + 1)} از ${count.format(Math.max(1, Math.ceil(shown.length / PAGE_SIZE)))}`;
    $("previous").disabled = page === 0; $("next").disabled = (page + 1) * PAGE_SIZE >= shown.length;
  }
  function process(label) {
    try {
      result = processContacts(records);
    } catch {
      status("پردازش کامل نشد. دوباره تلاش کنید یا فایل دیگری انتخاب کنید.");
      return;
    }
    page = 0;
    view.value = "all";
    view.disabled = false;
    for (const [id, key] of Object.entries(metricKeys)) $("metric-" + id).textContent = count.format(result.stats[key]);
    $("review").hidden = false;
    exportButton.disabled = false;
    render();
    status(result.stats.outputRows === 0
      ? "هیچ ردیفی پذیرفته نشد. دلیل رد را بررسی کنید. فایل خروجی فقط سرستون دارد."
      : result.stats.rejectedRows > 0
        ? `${label} ${count.format(result.stats.rejectedRows)} ردیف رد شد.`
        : label);
  }
  async function selectFile(files) {
    const file = files?.[0];
    clear(true);
    $("file-name").textContent = file?.name || "فایلی انتخاب نشده است";
    if (!file) { status("فایلی انتخاب نشده است."); return; }
    const ticket = generation;
    status("در حال خواندن فایل در همین تب…"); $("workspace").setAttribute("aria-busy", "true");
    try {
      if (files.length > 1) throw new CsvInputError("multiple-files");
      if (file.size > MAX_CSV_BYTES) throw new CsvInputError("size");
      let buffer;
      try { buffer = await file.arrayBuffer(); } catch { throw new CsvInputError("read"); }
      if (ticket !== generation) return;
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
      catch { throw new CsvInputError("encoding"); }
      records = parseCsvContacts(text); runFile.disabled = false;
      $("empty").textContent = "فایل معتبر است. برای نمایش نتیجه، پردازش محلی را شروع کنید.";
      status(`${count.format(records.length)} ردیف آماده پردازش محلی است. هیچ فایلی آپلود نشده است.`);
    } catch (error) {
      if (ticket !== generation) return;
      records = null; fileInput.setAttribute("aria-invalid", "true");
      $("file-error").textContent = error instanceof CsvInputError
        ? error.code === "row-width"
          ? `تعداد ستون‌های ردیف دادهٔ ${count.format(error.row)} با سرستون یکسان نیست.`
          : inputErrors[error.code]
        : inputErrors.read;
      $("file-error").hidden = false; status("فایل پذیرفته نشد. راهنمای خطا را بررسی کنید.");
    } finally { if (ticket === generation) $("workspace").setAttribute("aria-busy", "false"); }
  }
  fileInput.addEventListener("change", () => selectFile(fileInput.files));
  const dropZone = $("drop-zone");
  dropZone.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    dropZone.setAttribute("data-dragging", "");
  });
  dropZone.addEventListener("dragleave", event => {
    if (!dropZone.contains(event.relatedTarget)) dropZone.removeAttribute("data-dragging");
  });
  dropZone.addEventListener("drop", event => {
    dropZone.removeAttribute("data-dragging");
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    fileInput.value = "";
    selectFile(event.dataTransfer.files);
  });
  $("run").addEventListener("click", () => { clear(); records = sample; process("نمونه ساختگی پردازش شد. این ردیف‌ها متعلق به افراد واقعی نیستند."); });
  runFile.addEventListener("click", () => { if (records) process("پردازش محلی کامل شد. خروجی و هشدارها را پیش از دانلود بررسی کنید."); });
  view.addEventListener("change", () => { page = 0; render(); });
  $("previous").addEventListener("click", () => { page--; render(); });
  $("next").addEventListener("click", () => { page++; render(); });
  exportButton.addEventListener("click", () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([buildOutputCsv(result.selected)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "normalized-contacts.csv"; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status("دانلود آماده شد. خروجی یک نسخه محلی از داده است؛ آن را در محل امن نگه دارید.");
  });
  $("reset").addEventListener("click", () => { clear(); status("فضای کار پاک شد. برای شروع فایل جدیدی انتخاب کنید."); $("reset").focus(); });
  clear();
  for (const control of [fileInput, $("run"), $("reset")]) control.disabled = false;
}
