const stages = [
  {
    label: "Publish",
    title: "Publish a request for quotation",
    detail: "Cedar Office needs network installation and configuration.",
    fields: [["RFQ", "RFQ-5b9c604c"], ["Budget", "LKR 120,000–150,000"], ["Minimum score", "80 / 100"]],
    button: "Publish sample RFQ",
    event: "RFQ published · RFQ-5b9c604c",
  },
  {
    label: "Eligibility",
    title: "Check supplier eligibility",
    detail: "Blue Harbour Systems has active registration and a fictional compliance score of 95.",
    button: "Run demo eligibility check",
    event: "Demo eligibility passed · 95 / 100",
  },
  {
    label: "Seal",
    title: "Seal the sample quotation",
    detail: "Submit the fictional quotation. The buyer’s demo view keeps the amount hidden until the deadline.",
    fields: [["Supplier", "Blue Harbour Systems"], ["Document", "Sample quotation PDF"]],
    button: "Seal sample quotation",
    event: "Sample quotation sealed · Blue Harbour Systems",
  },
  {
    label: "Open",
    title: "Advance the demo deadline",
    detail: "Move the fictional request past its deadline so the buyer can review the amount.",
    fields: [["Quotation amount", "Sealed"]],
    button: "Advance demo deadline",
    event: "Deadline passed · quotation opened",
  },
  {
    label: "Award",
    title: "Review and award the bid",
    detail: "The sample quotation is open. The buyer can compare it with the published budget.",
    fields: [["Supplier", "Blue Harbour Systems"], ["Quotation amount", "LKR 130,000"]],
    button: "Award sample bid",
    event: "Demo award recorded · Blue Harbour Systems",
  },
];

const steps = document.querySelector("#steps");
const current = document.querySelector("#current");
const events = document.querySelector("#events");
const empty = document.querySelector("#empty");
const notice = document.querySelector("#notice");
let position = 0;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function render() {
  steps.replaceChildren(...stages.map(({ label }, index) => {
    const item = element("li", label);
    if (index < position) item.className = "done";
    if (index === position) item.setAttribute("aria-current", "step");
    return item;
  }));
  events.replaceChildren(...stages.slice(0, position).map(({ event }) => element("li", event)));
  empty.hidden = position > 0;
  const stage = stages[position];
  const title = element("h3", stage?.title ?? "Demo complete");
  title.id = "step-title";
  title.tabIndex = -1;
  current.replaceChildren(title, element("p", stage?.detail ?? "The audit trail shows the fictional award. Reset the demo to try the workflow again."));
  if (!stage) return;
  if (stage.fields) {
    const details = document.createElement("dl");
    for (const [label, value] of stage.fields) details.append(element("dt", label), element("dd", value));
    current.append(details);
  }
  if (stage.label === "Seal") {
    const link = element("a", "View sample PDF");
    link.href = "/demo-quotation.pdf";
    link.target = "_blank";
    link.rel = "noopener";
    const paragraph = document.createElement("p");
    paragraph.append(link);
    current.append(paragraph);
  }
  const next = element("button", stage.button);
  next.type = "button";
  next.addEventListener("click", () => {
    position += 1;
    render();
    notice.textContent = stage.event;
    document.querySelector("#step-title").focus();
  });
  current.append(next);
}

document.querySelector("#reset").addEventListener("click", () => {
  position = 0;
  notice.textContent = "Demo reset.";
  render();
  document.querySelector("#step-title").focus();
});
render();

const seededRequests = [
  ["RFQ-2026-005", "Enterprise laptop supply", "LKR 12M–14M", 3, 5],
  ["RFQ-2026-004", "Office furniture procurement", "LKR 4M–6M", 6, 3],
  ["RFQ-2026-003", "Cloud infrastructure services", "LKR 6M–8M", 9, 4],
  ["RFQ-2026-002", "Warehouse solar installation", "LKR 18M–20M", -1, 3],
  ["RFQ-2026-001", "Corporate printing services", "LKR 2M–4M", 12, 2],
];
const picker = document.querySelector("#request-picker");
const requestRows = document.querySelector("#requests");
const stats = document.querySelector("#demo-stats");
const supplierStatus = document.querySelector("#supplier-status");
const eligibility = document.querySelector("#eligibility");
const quotation = document.querySelector("#quotation");
const buyerPreview = document.querySelector("#buyer-preview");
const today = Date.now();
const currency = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("en-LK", { dateStyle: "medium" });
const requests = seededRequests.map(([id, title, budget, days, seededBids]) => ({
  id, title, budget, seededBids,
  deadline: today + days * 86_400_000,
  open: days > 0,
  bids: [],
}));
const requestById = new Map(requests.map((request) => [request.id, request]));
const selectedRequest = () => requestById.get(picker.value);
const bidCount = (request) => request.seededBids + request.bids.length;
let receiptFor;
let actionEvents = 0;

for (const request of requests) {
  const option = element("option", request.title);
  option.value = request.id;
  picker.append(option);
}

function updateDashboard() {
  const open = requests.filter((request) => request.open);
  const total = requests.reduce((sum, request) => sum + bidCount(request), 0);
  const counts = [
    ["Open RFQs", open.length],
    ["Sealed bids", open.reduce((sum, request) => sum + bidCount(request), 0)],
    ["Total bids", total],
    ["Audit events", requests.length + total + actionEvents],
  ];
  stats.replaceChildren(...counts.map(([label, count]) => {
    const card = element("div", "");
    card.className = "panel stat";
    card.append(element("span", label), element("strong", count));
    return card;
  }));
  requestRows.replaceChildren(...requests.map((request) => {
    const row = document.createElement("tr");
    const name = document.createElement("td");
    const button = element("button", request.title);
    button.type = "button";
    button.className = "request-link";
    button.addEventListener("click", () => {
      picker.value = request.id;
      selectRequest();
      picker.focus();
    });
    name.append(button, element("small", request.id));
    row.append(name, ...[request.budget, date.format(request.deadline), bidCount(request), request.open ? "Open" : "Closed"].map(value => element("td", value)));
    return row;
  }));
}

function updateBuyer() {
  const request = selectedRequest();
  buyerPreview.replaceChildren(
    element("h3", request.title),
    element("p", `${request.id} · ${bidCount(request)} quotations · ${request.open ? "Open" : "Closed"}`),
  );
  if (request.seededBids) {
    buyerPreview.append(element("p", `${request.seededBids} existing fictional quotations`));
  }
  if (request.bids.length) {
    const list = document.createElement("ul");
    for (const bid of request.bids) {
      list.append(element("li", `${bid.company} · ${request.open ? "Sealed" : currency.format(bid.amount)}`));
    }
    buyerPreview.append(list);
  }
  if (request.open) {
    const close = element("button", "Advance demo deadline");
    close.type = "button";
    close.addEventListener("click", () => {
      request.open = false;
      request.deadline = Date.now();
      actionEvents += 1;
      selectRequest();
      buyerPreview.querySelector("h3").tabIndex = -1;
      buyerPreview.querySelector("h3").focus();
    });
    buyerPreview.append(close);
  }
}

function selectRequest() {
  const request = selectedRequest();
  receiptFor = undefined;
  quotation.reset();
  quotation.hidden = true;
  eligibility.querySelector("button").disabled = !request.open;
  supplierStatus.textContent = request.open ? "" : "This demo RFQ is closed.";
  updateDashboard();
  updateBuyer();
}

picker.addEventListener("change", selectRequest);
eligibility.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(eligibility);
  const request = selectedRequest();
  receiptFor = request.open && fields.has("active") && Number(fields.get("score")) >= 80 ? request.id : undefined;
  quotation.hidden = !receiptFor;
  supplierStatus.textContent = receiptFor
    ? "Eligibility check complete · Demo proof"
    : "Eligibility requires active registration and a score of at least 80.";
});
quotation.addEventListener("submit", async (event) => {
  event.preventDefault();
  const request = selectedRequest();
  if (!request.open || receiptFor !== request.id) return;
  const fields = new FormData(quotation);
  const company = String(fields.get("company")).trim();
  const file = fields.get("pdf");
  if (!company) {
    supplierStatus.textContent = "Enter a company name.";
    return;
  }
  if (file.size && (file.size > 3_000_000 || await file.slice(0, 5).text() !== "%PDF-")) {
    supplierStatus.textContent = "Choose a PDF up to 3 MB.";
    return;
  }
  if (!request.open || receiptFor !== request.id) return;
  request.bids.push({ company, amount: Number(fields.get("amount")) });
  receiptFor = undefined;
  quotation.reset();
  quotation.hidden = true;
  supplierStatus.textContent = "Demo bid sealed. The buyer preview hides its amount until the deadline.";
  updateDashboard();
  updateBuyer();
});
selectRequest();
