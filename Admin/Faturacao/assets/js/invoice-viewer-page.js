(() => {
    const status = document.getElementById("invoiceViewerStatus");
    const errorMessage = document.getElementById("invoiceViewerError");

    function formatDate(value) {
        const dateValue = String(value || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return "Não indicada";
        const date = new Date(`${dateValue}T00:00:00`);
        return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        }).format(date);
    }

    function formatAmount(value, currency) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "Não indicada";
        const formatted = amount.toLocaleString(document.documentElement.lang || "pt-AO", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
        return `${formatted} ${currency || "Kz"}`;
    }

    async function openInvoice() {
        const parameters = new URLSearchParams(window.location.search);
        const invoiceId = parameters.get("invoiceId");
        const invoiceNumber = parameters.get("invoiceNumber");
        if (!invoiceId && !invoiceNumber) {
            throw new Error("A ligação não identifica uma factura.");
        }

        const response = await window.finoraApi.request("/invoices?take=500");
        if (!Array.isArray(response.data)) {
            throw new Error("O servidor devolveu as facturas num formato inválido.");
        }
        const invoices = response.data.length
            ? response.data
            : window.finoraDemoData?.invoices || [];
        const invoice = invoices.find((item) =>
            (invoiceId && String(item.id) === invoiceId)
            || (invoiceNumber && item.invoiceNumber === invoiceNumber),
        );
        if (!invoice) {
            throw new Error("Não foi possível encontrar a factura solicitada.");
        }

        const descriptions = Array.isArray(invoice.items)
            ? invoice.items.map((item) => item.description).filter(Boolean).join(", ")
            : "";
        window.finoraInvoicePdf.open({
            number: invoice.invoiceNumber,
            documentType: "invoice",
            clientName: invoice.clientName || "Cliente",
            email: invoice.clientEmail || "",
            amount: formatAmount(invoice.total, invoice.currency),
            status: invoice.status || "Pendente",
            dueDate: formatDate(invoice.dueDate),
            description: descriptions || "Serviços profissionais",
        });
        status.hidden = true;
    }

    window.finoraAuth.ready.then((user) => {
        if (!user) return;
        openInvoice().catch((error) => {
            status.hidden = true;
            errorMessage.hidden = false;
            errorMessage.textContent = error.message;
        });
    });
})();
