(() => {
    const upload = document.getElementById("invoiceTemplateUpload");
    const templateGrid = document.getElementById("templateGrid");
    const templateCount = document.getElementById("templateCount");
    const createdInvoiceRows = document.getElementById("createdInvoiceRows");
    const toast = document.getElementById("invoiceCreationToast");
    let toastTimer;

    function companyKey() {
        return String(window.finoraAuth.user?.companyId ?? "default");
    }

    function storageKey() {
        return `finora.invoiceTemplates.${companyKey()}`;
    }

    function getTemplates() {
        try {
            return JSON.parse(localStorage.getItem(storageKey()) || "[]");
        } catch {
            return [];
        }
    }

    function saveTemplates(templates) {
        localStorage.setItem(storageKey(), JSON.stringify(templates));
    }

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add("is-visible");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
    }

    function extensionLabel(fileName) {
        return fileName.split(".").pop()?.slice(0, 4) || "FILE";
    }

    function renderTemplates() {
        const templates = getTemplates();
        templateCount.textContent = String(templates.length + 1);
        templateGrid.replaceChildren();
        const demoCard = document.createElement("article");
        demoCard.className = "template-card demo-invoice-card";
        const demoIcon = document.createElement("span");
        demoIcon.className = "template-card-icon";
        demoIcon.textContent = "PDF";
        const demoDetails = document.createElement("span");
        const demoName = document.createElement("strong");
        demoName.textContent = "Factura de demonstração";
        const demoMeta = document.createElement("small");
        demoMeta.textContent = "Modelo de exemplo · PDF";
        demoDetails.append(demoName, demoMeta);
        const demoButton = document.createElement("button");
        demoButton.type = "button";
        demoButton.textContent = "Pré-visualizar";
        demoButton.addEventListener("click", () => {
            window.finoraInvoicePdf?.open({
                number: "INV-DEMO-2026",
                documentType: "invoice",
                clientName: "Cliente de demonstração",
                email: "cliente@example.invalid",
                amount: "125,00 Kz",
                status: "Pendente",
                dueDate: "31 Dez 2026",
                description: "Serviços de faturação (demonstração)"
            });
        });
        demoCard.append(demoIcon, demoDetails, demoButton);
        templateGrid.append(demoCard);

        templates.forEach((template) => {
            const card = document.createElement("article");
            card.className = "template-card";
            const icon = document.createElement("span");
            icon.className = "template-card-icon";
            icon.textContent = extensionLabel(template.name);
            const details = document.createElement("span");
            const name = document.createElement("strong");
            name.textContent = template.name;
            const meta = document.createElement("small");
            meta.textContent = `${template.size} · ${template.createdAt}`;
            details.append(name, meta);
            const open = document.createElement("a");
            open.href = template.dataUrl;
            open.download = template.name;
            open.textContent = "Abrir";
            card.append(icon, details, open);
            templateGrid.append(card);
        });
    }

    upload.addEventListener("change", async () => {
        const file = upload.files?.[0];
        if (!file) return;
        if (file.size > 1024 * 1024) {
            showToast("Escolha um ficheiro com menos de 1 MB.");
            upload.value = "";
            return;
        }
        try {
            const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(file);
            });
            const templates = getTemplates();
            templates.unshift({
                id: crypto.randomUUID(),
                name: file.name,
                size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
                createdAt: new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO").format(new Date()),
                dataUrl,
            });
            saveTemplates(templates);
            renderTemplates();
            showToast(`Modelo "${file.name}" carregado.`);
        } catch (error) {
            showToast(error.message || "Não foi possível carregar o modelo.");
        }
        upload.value = "";
    });

    function formatDate(value) {
        if (!value) return "—";
        return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        }).format(new Date(`${value}T00:00:00`));
    }

    function formatAmount(invoice) {
        return `${Number(invoice.total || 0).toLocaleString(document.documentElement.lang || "pt-AO", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })} ${invoice.currency || "Kz"}`;
    }

    async function loadInvoices() {
        createdInvoiceRows.replaceChildren();
        try {
            const response = await window.finoraApi.request("/invoices");
            const invoices = response.data || [];
            document.getElementById("createdInvoicesDescription").textContent =
                `${invoices.length} factura(s) associada(s) à empresa actual.`;
            if (!invoices.length) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");
                cell.colSpan = 6;
                cell.className = "invoice-empty";
                cell.textContent = "Ainda não existem facturas criadas pela empresa.";
                row.append(cell);
                createdInvoiceRows.append(row);
                return;
            }
            invoices.forEach((invoice) => {
                const row = document.createElement("tr");
                [invoice.invoiceNumber, invoice.clientName || "—", formatAmount(invoice),
                    invoice.status, formatDate(invoice.issueDate), formatDate(invoice.dueDate)]
                    .forEach((value, index) => {
                        const cell = document.createElement("td");
                        if (index === 0) {
                            const strong = document.createElement("strong");
                            strong.textContent = value;
                            cell.append(strong);
                        } else {
                            cell.textContent = value;
                        }
                        row.append(cell);
                    });
                createdInvoiceRows.append(row);
            });
        } catch (error) {
            showToast(error.message);
        }
    }

    document.getElementById("refreshCreatedInvoices").addEventListener("click", loadInvoices);
    window.finoraAuth.ready.then(() => {
        renderTemplates();
        loadInvoices();
    }).catch((error) => showToast(error.message));
})();