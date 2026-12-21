const invoiceRows = document.getElementById("invoiceRows");
const invoiceSearch = document.getElementById("invoiceSearch");
const globalSearch = document.getElementById("globalSearch");
const tableCount = document.getElementById("tableCount");
const pageToast = document.getElementById("pageToast");
const selectAll = document.getElementById("selectAllInvoices");
const invoiceDialog = document.getElementById("invoiceDialog");
const invoiceForm = document.getElementById("invoiceForm");
const invoiceItems = document.getElementById("invoiceItems");
const invoiceClient = document.getElementById("invoiceClient");
const invoiceCurrency = document.getElementById("invoiceCurrency");
const invoiceIssueDate = document.getElementById("invoiceIssueDate");
const invoiceDueDate = document.getElementById("invoiceDueDate");
const invoiceDiscount = document.getElementById("invoiceDiscount");
let activeStatus = "all";
let activeDateRange = null;
let toastTimer;
let totalInvoiceCount = 0;

function showToast(message) {
    pageToast.textContent = message;
    pageToast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
        pageToast.classList.remove("is-visible");
    }, 2800);
}

function filterInvoices() {
    const query = invoiceSearch.value.trim().toLocaleLowerCase();
    let visibleCount = 0;

    invoiceRows.querySelectorAll("tr").forEach(function (row) {
        const statusMatches =
            activeStatus === "all" || row.dataset.status === activeStatus;
        const queryMatches = row.textContent.toLocaleLowerCase().includes(query);
        const dueDate = row.dataset.dueDate
            || window.finoraParseLocalizedDate(row.cells[5]?.textContent || "");
        if (dueDate) row.dataset.dueDate = dueDate;
        const dateMatches = !activeDateRange
            || Boolean(dueDate)
                && dueDate >= activeDateRange.startDate
                && dueDate <= activeDateRange.endDate;
        const isVisible = statusMatches && queryMatches && dateMatches;
        row.hidden = !isVisible;
        if (isVisible) visibleCount += 1;
    });

    tableCount.textContent = `Mostrando ${visibleCount} de ${totalInvoiceCount} facturas`;
}

document.addEventListener("finora:daterangechange", function (event) {
    activeDateRange = event.detail;
    filterInvoices();
});

function formatInvoiceAmount(amount) {
    return amount.toLocaleString(document.documentElement.lang || "pt-AO", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function updateInvoiceClientDetails(invoices) {
    const clientDetails = document.getElementById("invoiceClientDetails");
    const clientCount = document.getElementById("invoiceClientDetailsCount");
    const clients = new Map();

    invoices.forEach(function (invoice) {
        const key = String(invoice.clientId ?? invoice.clientEmail ?? invoice.clientName);
        const current = clients.get(key) || {
            name: invoice.clientName || "Cliente",
            email: invoice.clientEmail || "",
            invoiceCount: 0,
            total: 0
        };
        current.invoiceCount += 1;
        current.total += Number(invoice.total) || 0;
        clients.set(key, current);
    });

    clientCount.textContent = String(clients.size);
    clientDetails.replaceChildren();

    if (!clients.size) {
        const empty = document.createElement("p");
        empty.className = "invoice-client-details-empty";
        empty.textContent = "Não existem clientes associados às facturas.";
        clientDetails.append(empty);
        return;
    }

    clients.forEach(function (client) {
        const card = document.createElement("article");
        card.className = "invoice-client-detail-card";

        const avatar = document.createElement("span");
        avatar.className = "invoice-client-detail-avatar";
        const nameParts = client.name.split(/\s+/).filter(Boolean);
        avatar.textContent = (nameParts.length > 1
            ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`
            : nameParts[0]?.slice(0, 2) || "")
            .toLocaleUpperCase();

        const copy = document.createElement("div");
        copy.className = "invoice-client-detail-copy";
        const name = document.createElement("strong");
        name.textContent = client.name;
        const email = document.createElement("small");
        email.textContent = client.email || "E-mail não indicado";
        copy.append(name, email);

        const summary = document.createElement("div");
        summary.className = "invoice-client-detail-summary";
        const count = document.createElement("span");
        count.textContent = `${client.invoiceCount} factura${client.invoiceCount === 1 ? "" : "s"}`;
        const total = document.createElement("strong");
        total.textContent = `${formatInvoiceAmount(client.total)}Kz`;
        summary.append(count, total);

        card.append(avatar, copy, summary);
        clientDetails.append(card);
    });
}

function updateInvoiceMetrics(invoices) {
    const totals = {
        all: 0,
        Pago: 0,
        Pendente: 0,
        Vencido: 0
    };
    const counts = {
        all: invoices.length,
        Pago: 0,
        Pendente: 0,
        Vencido: 0
    };

    invoices.forEach(function (invoice) {
        const amount = Number(invoice.total) || 0;
        totals.all += amount;
        if (Object.prototype.hasOwnProperty.call(totals, invoice.status)) {
            totals[invoice.status] += amount;
            counts[invoice.status] += 1;
        }

    });

    document.getElementById("invoiceTotalValue").textContent =
        `${formatInvoiceAmount(totals.all)}Kz`;
    document.getElementById("invoiceCollectedValue").textContent =
        `${formatInvoiceAmount(totals.Pago)}Kz`;
    document.getElementById("invoicePendingValue").textContent =
        `${formatInvoiceAmount(totals.Pendente)}Kz`;
    document.getElementById("invoiceOverdueValue").textContent =
        `${formatInvoiceAmount(totals.Vencido)}Kz`;
    document.getElementById("invoiceTotalCount").textContent =
        `${counts.all} factura${counts.all === 1 ? "" : "s"}`;
    document.getElementById("invoiceCollectedCount").textContent =
        `${counts.Pago} factura${counts.Pago === 1 ? "" : "s"} paga${counts.Pago === 1 ? "" : "s"}`;
    document.getElementById("invoicePendingCount").textContent =
        `${counts.Pendente} factura${counts.Pendente === 1 ? "" : "s"} aguardando pagamento`;
    document.getElementById("invoiceOverdueCount").textContent =
        `${counts.Vencido} factura${counts.Vencido === 1 ? "" : "s"} vencida${counts.Vencido === 1 ? "" : "s"}`;
    document.getElementById("invoiceCountBadge").textContent = String(counts.all);
    document.getElementById("invoiceReminderText").textContent =
        `${counts.Vencido} factura${counts.Vencido === 1 ? "" : "s"} em atraso totalizam ${formatInvoiceAmount(totals.Vencido)} Kz. Envie uma notificação para ajudar os clientes a manter os pagamentos em ordem.`;
    document.getElementById("invoicePageSummary").textContent =
        counts.all > 0 ? "Pagina 1 of 1" : "Pagina 0 of 0";
}

function createInvoiceRow(invoice) {
    const row = document.createElement("tr");
    row.dataset.status = invoice.status;
    row.dataset.dueDate = invoice.dueDate;

    const checkboxCell = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", `Seleccionar ${invoice.invoiceNumber}`);
    checkboxCell.append(checkbox);

    const numberCell = document.createElement("td");
    const numberText = document.createElement("strong");
    numberText.textContent = invoice.invoiceNumber;
    numberCell.append(numberText);

    const clientCell = document.createElement("td");
    const client = document.createElement("span");
    client.className = "client-cell";
    const avatar = document.createElement("i");
    const initials = (invoice.clientName || "")
        .split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toLocaleUpperCase();
    avatar.textContent = initials;
    const details = document.createElement("span");
    const name = document.createElement("span");
    name.textContent = invoice.clientName || "";
    const email = document.createElement("small");
    email.textContent = invoice.clientEmail || "";
    details.append(name, email);
    client.append(avatar, details);
    clientCell.append(client);

    const amountCell = document.createElement("td");
    amountCell.className = "amount-cell";
    amountCell.textContent = `${formatInvoiceAmount(invoice.total)}${invoice.currency}`;

    const statusCell = document.createElement("td");
    const status = document.createElement("span");
    const statusClass = {
        Pago: "paid",
        Pendente: "pending",
        Vencido: "overdue",
        Rascunho: "draft"
    }[invoice.status] || "pending";
    status.className = `status-pill status-${statusClass}`;
    status.textContent = `• ${invoice.status}`;
    statusCell.append(status);

    const dueDateCell = document.createElement("td");
    dueDateCell.textContent = new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(new Date(invoice.dueDate));

    const actionCell = document.createElement("td");
    const action = document.createElement("a");
    action.href = `#invoice-${invoice.invoiceNumber.split("-").pop()}`;
    action.textContent = "Visualizar factura";
    actionCell.append(action);

    const menuCell = document.createElement("td");
    const menu = document.createElement("button");
    menu.className = "row-menu";
    menu.type = "button";
    menu.setAttribute("aria-label", `Mais opções para ${invoice.invoiceNumber}`);
    menu.textContent = "···";
    menuCell.append(menu);

    row.append(checkboxCell, numberCell, clientCell, amountCell, statusCell,
        dueDateCell, actionCell, menuCell);
    return row;
}

async function loadInvoices() {
    const response = await window.finoraApi.request("/invoices");
    const invoices = response.data?.length
        ? response.data
        : window.finoraDemoData?.invoices || [];
    invoiceRows.replaceChildren(...invoices.map(createInvoiceRow));
    totalInvoiceCount = invoices.length;
    updateInvoiceMetrics(invoices);
    updateInvoiceClientDetails(invoices);
    activeDateRange = null;
    filterInvoices();
}

function updateInvoiceTotals() {
    const subtotal = [...invoiceItems.querySelectorAll(".invoice-item-row")].reduce(
        function (sum, item) {
            const quantity = Number(item.querySelector(".item-quantity").value) || 0;
            const price = Number(item.querySelector(".item-price").value) || 0;
            return sum + quantity * price;
        },
        0
    );
    const tax = subtotal * Number(document.getElementById("invoiceTax").value) / 100;
    const discount = Number(invoiceDiscount.value) || 0;
    const total = subtotal + tax - discount;
    const currency = invoiceCurrency.value;
    const format = (amount) => `${formatInvoiceAmount(amount)} ${currency}`;

    document.getElementById("invoiceSubtotal").textContent = format(subtotal);
    document.getElementById("invoiceTaxDiscount").textContent = format(tax - discount);
    document.getElementById("invoiceTotal").textContent = format(total);
    invoiceDiscount.setCustomValidity(
        discount > subtotal + tax ? window.finoraTranslate("O desconto não pode exceder o subtotal e o imposto.") : ""
    );
    document.querySelectorAll(".currency-label").forEach(function (label) {
        label.textContent = currency;
    });
}

function updateInvoiceNumber() {
    const numbers = [...invoiceRows.querySelectorAll("td:nth-child(2) strong")]
        .map((cell) => Number(cell.textContent.match(/(\d+)$/)?.[1]))
        .filter(Number.isFinite);
    const nextNumber = Math.max(1048, ...numbers) + 1;
    document.getElementById("invoiceNumber").value =
        `INV-${new Date().getFullYear()}-${nextNumber}`;
}

async function populateInvoiceClients() {
    const response = await window.finoraApi.request("/clients");
    invoiceClient.replaceChildren(new Option("Seleccione um cliente", ""));
    response.data.forEach(function (client) {
        const option = new Option(`${client.name} (${client.email || ""})`, String(client.id));
        option.dataset.clientName = client.name;
        option.dataset.clientEmail = client.email || "";
        option.dataset.clientId = String(client.id);
        invoiceClient.add(option);
    });
}

function updateInvoiceItemButtons() {
    const rows = [...invoiceItems.querySelectorAll(".invoice-item-row")];
    rows.forEach(function (row) {
        row.querySelector(".remove-invoice-item").disabled = rows.length === 1;
    });
}

async function prepareInvoiceForm() {
    invoiceForm.reset();
    invoiceItems.querySelectorAll(".invoice-item-row").forEach(function (row, index) {
        if (index > 0) row.remove();
    });
    updateInvoiceItemButtons();
    await populateInvoiceClients();
    updateInvoiceNumber();
    invoiceDueDate.setCustomValidity("");

    const today = new Date();
    const dueDate = new Date(today);
    dueDate.setDate(dueDate.getDate() + 30);
    const toDateInput = (date) => {
        const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
        return localDate.toISOString().slice(0, 10);
    };
    invoiceIssueDate.value = toDateInput(today);
    invoiceDueDate.value = toDateInput(dueDate);
    invoiceDueDate.min = invoiceIssueDate.value;
    updateInvoiceTotals();
}

document.getElementById("createInvoiceButton").addEventListener("click", async function () {
    document.querySelector(".invoice-create-dropdown")?.removeAttribute("open");
    try {
        await prepareInvoiceForm();
        invoiceDialog.showModal();
    } catch (error) {
        showToast(error.message);
    }
});

document.getElementById("closeInvoiceDialog").addEventListener("click", function () {
    invoiceDialog.close();
});

document.getElementById("cancelInvoice").addEventListener("click", function () {
    invoiceDialog.close();
});

document.getElementById("addInvoiceItem").addEventListener("click", function () {
    const row = invoiceItems.querySelector(".invoice-item-row").cloneNode(true);
    row.querySelector(".item-name").value = "Identidade de marca";
    row.querySelector(".item-quantity").value = "1";
    row.querySelector(".item-price").value = "0";
    invoiceItems.append(row);
    updateInvoiceItemButtons();
    updateInvoiceTotals();
    row.querySelector(".item-name").focus();
});

invoiceItems.addEventListener("click", function (event) {
    const removeButton = event.target.closest(".remove-invoice-item");
    if (!removeButton || invoiceItems.querySelectorAll(".invoice-item-row").length === 1) {
        return;
    }

    removeButton.closest(".invoice-item-row").remove();
    updateInvoiceItemButtons();
    updateInvoiceTotals();
});

invoiceItems.addEventListener("input", updateInvoiceTotals);
document.getElementById("invoiceTax").addEventListener("change", updateInvoiceTotals);
invoiceCurrency.addEventListener("change", updateInvoiceTotals);
invoiceDiscount.addEventListener("input", updateInvoiceTotals);
invoiceIssueDate.addEventListener("change", function () {
    invoiceDueDate.min = invoiceIssueDate.value;
    invoiceDueDate.setCustomValidity(
        invoiceDueDate.value < invoiceIssueDate.value
            ? window.finoraTranslate("A data de vencimento deve ser igual ou posterior à data de emissão.")
            : ""
    );
});
invoiceDueDate.addEventListener("change", function () {
    invoiceDueDate.setCustomValidity(
        invoiceDueDate.value < invoiceIssueDate.value
            ? window.finoraTranslate("A data de vencimento deve ser igual ou posterior à data de emissão.")
            : ""
    );
});

invoiceForm.addEventListener("submit", async function (event) {
    if (event.submitter?.id !== "saveInvoice") return;
    event.preventDefault();
    if (!invoiceForm.reportValidity()) return;

    const selectedClient = invoiceClient.selectedOptions[0];
    const currency = invoiceCurrency.value;
    const invoiceNumber = document.getElementById("invoiceNumber").value;
    const items = [...invoiceItems.querySelectorAll(".invoice-item-row")].map((item) => ({
        productId: null,
        description: item.querySelector(".item-name").value.trim(),
        quantity: Number(item.querySelector(".item-quantity").value),
        unitPrice: Number(item.querySelector(".item-price").value)
    }));
    const request = {
        invoiceNumber,
        clientId: Number(selectedClient.dataset.clientId),
        issueDate: invoiceIssueDate.value,
        dueDate: invoiceDueDate.value,
        status: "Pendente",
        currency,
        taxRate: Number(document.getElementById("invoiceTax").value),
        discount: Number(invoiceDiscount.value) || 0,
        items
    };
    try {
        const response = await window.finoraApi.request("/invoices", {
            method: "POST",
            body: JSON.stringify(request)
        });
        invoiceRows.prepend(createInvoiceRow(response.data));
    } catch (error) {
        showToast(error.message);
        return;
    }
    invoiceDialog.close();
    filterInvoices();
    const emailNotice = invoiceForm.querySelector('[name="sendEmail"]').checked
        ? " O envio por e-mail ainda não está configurado."
        : "";
    showToast(`Factura ${invoiceNumber} adicionada à lista.${emailNotice}`);
});

window.finoraAuth.ready.then(loadInvoices).catch((error) => showToast(error.message));

document.querySelectorAll(".tab-button").forEach(function (button) {
    button.addEventListener("click", function () {
        activeStatus = button.dataset.status;
        document.querySelectorAll(".tab-button").forEach(function (tab) {
            const isActive = tab === button;
            tab.classList.toggle("is-active", isActive);
            tab.setAttribute("aria-selected", String(isActive));
        });
        filterInvoices();
    });
});

invoiceSearch.addEventListener("input", filterInvoices);
globalSearch.addEventListener("input", function () {
    invoiceSearch.value = globalSearch.value;
    filterInvoices();
});

selectAll.addEventListener("change", function () {
    invoiceRows.querySelectorAll("tr:not([hidden]) input[type='checkbox']").forEach(
        function (checkbox) {
            checkbox.checked = selectAll.checked;
        }
    );
});

document.getElementById("exportInvoices").addEventListener("click", function () {
    const rows = [...invoiceRows.querySelectorAll("tr:not([hidden])")];
    const csvRows = [
        ["Número da factura", "Cliente", "Quantia", "Estado", "Data de vencimento"],
        ...rows.map(function (row) {
            const cells = row.querySelectorAll("td");
            return [
                cells[1].textContent.trim(),
                cells[2].querySelector(".client-cell > span").childNodes[0].textContent.trim(),
                cells[3].textContent.trim(),
                cells[4].textContent.trim().replace(/^•\s*/, ""),
                cells[5].textContent.trim()
            ];
        })
    ];
    window.finoraExportRows({
        rows: csvRows,
        fileName: "finora-facturas",
        sheetName: "Facturas",
        format: document.querySelector(".finora-export-format")?.value || "csv"
    });
});

document.getElementById("filterButton").addEventListener("click", function () {
    showToast("Use os separadores de estado ou a pesquisa para filtrar facturas.");
});

document.getElementById("sendReminders").addEventListener("click", function () {
    showToast("O envio de notificações será ligado ao serviço de faturação.");
});

document.getElementById("previousPage").addEventListener("click", function () {
    showToast("Está na primeira página de facturas.");
});

document.getElementById("nextPage").addEventListener("click", function () {
    showToast("As páginas seguintes serão carregadas quando os dados estiverem ligados.");
});
