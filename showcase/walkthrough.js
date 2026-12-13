const roles = {
  buyer: {
    title: "Publish an RFQ",
    summary:
      "Set the requirements, deadline and minimum compliance score. Compare bids once the deadline passes.",
    image: "rfq-form.jpg",
    alt: "Buyer form for publishing a fictional request for quotation",
  },
  supplier: {
    title: "Prove eligibility and seal a quotation",
    summary:
      "The Supplier portal confirmed a Midnight Preprod transaction and attached its proof receipt to a sealed fictional bid.",
    image: "midnight-preprod-receipt.png",
    alt: "Supplier form showing the Midnight Preprod verified badge and transaction hash",
  },
  audit: {
    title: "Check the document and audit trail",
    summary:
      "Compare the quotation PDF with its recorded hash, then review the recorded procurement events.",
    image: "authentic-pdf.jpg",
    alt: "Audit explorer showing a successful PDF integrity check",
  },
};

const buttons = [...document.querySelectorAll("[data-role]")];
const title = document.querySelector("#role-title");
const summary = document.querySelector("#role-summary");
const image = document.querySelector("#role-image");

for (const button of buttons) {
  button.addEventListener("click", () => {
    const role = roles[button.dataset.role];
    title.textContent = role.title;
    summary.textContent = role.summary;
    image.src = "docs/user-guide/images/" + role.image;
    image.alt = role.alt;
    for (const option of buttons) {
      option.setAttribute("aria-pressed", String(option === button));
    }
  });
}
