(() => {
    const form = document.getElementById("invoiceBuilderForm");
    const clientSelect = document.getElementById("builderClient");
    const issueDate = document.getElementById("builderIssueDate");
    const dueDate = document.getElementById("builderDueDate");
    const items = document.getElementById("builderItems");
    const templateLinkForm = document.getElementById("templateLinkForm");
    const templateSelect = document.getElementById("templateLinkTemplate");
    const templateLinkList = document.getElementById("templateLinkList");
    const toast = document.getElementById("invoiceBuilderToast");
    let toastTimer;

    function companyKey() {
        return String(window.finoraAuth.user?.companyId ?? "default");
    }

    function templatesKey() {
        return `finora.invoiceTemplates.${companyKey()}`;
    }

    function linksKey() {
        return `finora.invoiceTemplateLinks.${companyKey()}`;
    }

    function readStorage(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || "[]");
        } catch {
            return [];
        }
    }

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add("is-visible");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
    }

    function toDateInput(date) {
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }

    function populateTemplates() {
        const templates = readStorage(templatesKey());
        templateSelect.replaceChildren(new Option("Seleccione um modelo", ""));
        templates.forEach((template) => templateSelect.add(new Option(template.name, template.id)));
    }

    function renderLinks() {
        const links = readStorage(linksKey());
        templateLinkList.replaceChildren();
        if (!links.length) {
            const empty = document.createElement("p");
            empty.className = "template-empty";
            empty.textContent = "Ainda não existem ligações.";
            templateLinkList.append(empty);
            return;
        }
        links.forEach((link) => {
            const row = document.createElement("div");
            row.className = "template-link-row";
            const copy = document.createElement("span");
            const title = document.createElement("strong");
            title.textContent = link.name;
            const url = document.createElement("small");
            url.textContent = link.url;
            copy.append(title, url);
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Eliminar";
            remove.addEventListener("click", () => {
                localStorage.setItem(linksKey(), JSON.stringify(readStorage(linksKey()).filter((item) => item.id !== link.id)));
                renderLinks();
            });
            row.append(copy, remove);
            templateLinkList.append(row);
        });
    }

    templateLinkForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!templateLinkForm.reportValidity()) return;
        const template = readStorage(templatesKey()).find((item) => item.id === templateSelect.value);
        if (!template) {
            showToast("Seleccione um modelo carregado.");
            return;
        }
        const links = readStorage(linksKey());
        links.unshift({
            id: crypto.randomUUID(),
            templateId: template.id,
            templateName: template.name,
            name: document.getElementById("templateLinkName").value.trim(),
            url: document.getElementById("templateLinkUrl").value.trim(),
        });
        localStorage.setItem(linksKey(), JSON.stringify(links));
        templateLinkForm.reset();
        populateTemplates();
        renderLinks();
        showToast("Ligação criada.");
    });

    document.getElementById("addBuilderItem").addEventListener("click", () => {
        const row = items.querySelector(".builder-item").cloneNode(true);
        row.querySelector(".builder-item-name").value = "";
        row.querySelector(".builder-item-quantity").value = "1";
        row.querySelector(".builder-item-price").value = "0";
        items.append(row);
    });

    async function populateClients() {
        const response = await window.finoraApi.request("/clients");
        clientSelect.replaceChildren(new Option("Seleccione um cliente", ""));
        response.data.forEach((client) => clientSelect.add(new Option(
            `${client.name} (${client.email || ""})`,
            String(client.id),
        )));
    }

    function setDates() {
        const today = new Date();
        const due = new Date(today);
        due.setDate(due.getDate() + 30);
        issueDate.value = toDateInput(today);
        dueDate.value = toDateInput(due);
        dueDate.min = issueDate.value;
    }

    issueDate.addEventListener("change", () => {
        dueDate.min = issueDate.value;
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const request = {
            invoiceNumber: document.getElementById("builderInvoiceNumber").value,
            clientId: Number(clientSelect.value),
            issueDate: issueDate.value,
            dueDate: dueDate.value,
            status: "Pendente",
            currency: document.getElementById("builderCurrency").value,
            taxRate: 0,
            discount: 0,
            items: [...items.querySelectorAll(".builder-item")].map((item) => ({
                productId: null,
                description: item.querySelector(".builder-item-name").value.trim(),
                quantity: Number(item.querySelector(".builder-item-quantity").value),
                unitPrice: Number(item.querySelector(".builder-item-price").value),
            })),
        };
        try {
            await window.finoraApi.request("/invoices", {
                method: "POST",
                body: JSON.stringify(request),
            });
            window.location.href = "invoice-creation.html";
        } catch (error) {
            showToast(error.message);
        }
    });

    window.finoraAuth.ready.then(async () => {
        const today = new Date();
        document.getElementById("builderInvoiceNumber").value =
            `INV-${today.getFullYear()}-${String(today.getTime()).slice(-6)}`;
        setDates();
        populateTemplates();
        renderLinks();
        await populateClients();
    }).catch((error) => showToast(error.message));
})();
