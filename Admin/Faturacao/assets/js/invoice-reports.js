(() => {
    const reportMonth = document.getElementById("invoiceReportMonth");
    const reportRows = document.getElementById("invoiceReportRows");
    const reportCount = document.getElementById("invoiceReportCount");
    const reportTotal = document.getElementById("invoiceReportTotal");
    const reportStatus = document.getElementById("invoiceReportStatus");
    const reportEmpty = document.getElementById("invoiceReportEmpty");
    const periodButtons = [...document.querySelectorAll("[data-period]")];
    let activePeriod = "monthly";
    let invoices = [];

    const today = new Date();
    reportMonth.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    function createdDate(invoice) {
        const value = String(invoice.createdAt || invoice.issueDate || "");
        const date = value.slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
    }

    function addDays(date, amount) {
        const result = new Date(date);
        result.setDate(result.getDate() + amount);
        return result;
    }

    function toDateKey(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    function formatDate(date) {
        return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            day: "2-digit",
            month: "short",
        }).format(date);
    }

    function getBuckets() {
        const [yearText, monthText] = reportMonth.value.split("-");
        const year = Number(yearText);
        const monthIndex = Number(monthText) - 1;
        if (!Number.isInteger(year) || !Number.isInteger(monthIndex)
            || monthIndex < 0 || monthIndex > 11) return [];

        const monthStart = new Date(year, monthIndex, 1);
        const monthEnd = new Date(year, monthIndex + 1, 0);
        const buckets = [];

        if (activePeriod === "daily") {
            for (let day = 1; day <= monthEnd.getDate(); day += 1) {
                const date = new Date(year, monthIndex, day);
                const key = toDateKey(date);
                buckets.push({ label: formatDate(date), start: key, end: key });
            }
            return buckets;
        }

        if (activePeriod === "weekly") {
            let weekStart = addDays(monthStart, -((monthStart.getDay() + 6) % 7));
            while (weekStart <= monthEnd) {
                const weekEnd = addDays(weekStart, 6);
                const start = weekStart < monthStart ? monthStart : weekStart;
                const end = weekEnd > monthEnd ? monthEnd : weekEnd;
                buckets.push({
                    label: `${formatDate(start)} – ${formatDate(end)}`,
                    start: toDateKey(start),
                    end: toDateKey(end),
                });
                weekStart = addDays(weekStart, 7);
            }
            return buckets;
        }

        for (let month = 0; month < 12; month += 1) {
            const start = new Date(year, month, 1);
            const end = new Date(year, month + 1, 0);
            buckets.push({
                label: new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
                    month: "long",
                }).format(start),
                start: toDateKey(start),
                end: toDateKey(end),
            });
        }
        return buckets;
    }

    function render() {
        const buckets = getBuckets();
        const rows = buckets.map((bucket) => ({
            ...bucket,
            count: 0,
        }));

        invoices.forEach((invoice) => {
            const date = createdDate(invoice);
            if (!date) return;
            const bucket = rows.find((item) => date >= item.start && date <= item.end);
            if (bucket) bucket.count += 1;
        });

        const total = rows.reduce((sum, bucket) => sum + bucket.count, 0);
        const maxCount = Math.max(1, ...rows.map((bucket) => bucket.count));
        reportRows.replaceChildren(...rows.map((bucket) => {
            const row = document.createElement("tr");
            const periodCell = document.createElement("td");
            periodCell.textContent = bucket.label;
            const countCell = document.createElement("td");
            const count = document.createElement("strong");
            count.textContent = String(bucket.count);
            countCell.append(count);
            const volumeCell = document.createElement("td");
            const bar = document.createElement("span");
            bar.className = "invoice-report-bar";
            bar.setAttribute("aria-label", `${bucket.count} facturas`);
            bar.style.setProperty(
                "--invoice-report-bar-width",
                `${bucket.count === 0 ? 0 : Math.max(4, bucket.count / maxCount * 100)}%`,
            );
            volumeCell.append(bar);
            row.append(periodCell, countCell, volumeCell);
            return row;
        }));

        reportCount.textContent = String(total);
        reportTotal.querySelector("strong").textContent = String(total);
        const [yearText, monthText] = reportMonth.value.split("-");
        const monthLabel = new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            month: "long",
            year: "numeric",
        }).format(new Date(Number(yearText), Number(monthText) - 1, 1));
        reportTotal.querySelector("span").textContent = activePeriod === "monthly"
            ? `facturas criadas em ${yearText}`
            : `facturas criadas no mês de ${monthLabel}`;
        reportEmpty.hidden = total > 0;
        reportEmpty.textContent = invoices.length
            ? "Não existem facturas criadas neste período."
            : "Ainda não existem facturas para apresentar.";
    }

    periodButtons.forEach((button) => {
        button.addEventListener("click", () => {
            activePeriod = button.dataset.period;
            periodButtons.forEach((periodButton) => {
                const isActive = periodButton === button;
                periodButton.classList.toggle("is-active", isActive);
                periodButton.setAttribute("aria-pressed", String(isActive));
            });
            render();
        });
    });

    reportMonth.addEventListener("change", render);
    document.addEventListener("finora:languagechange", render);

    window.finoraAuth.ready.then(async (user) => {
        if (!user) return;
        try {
            reportStatus.hidden = false;
            const response = await window.finoraApi.request("/invoices?take=500");
            if (!Array.isArray(response.data)) {
                throw new Error("O servidor devolveu as facturas num formato inválido.");
            }
            invoices = response.data.length
                ? response.data
                : window.finoraDemoData?.invoices || [];
            reportStatus.hidden = true;
            render();
        } catch (error) {
            reportStatus.textContent = error.message;
            reportEmpty.hidden = false;
            reportEmpty.textContent = "Não foi possível carregar o relatório de facturas.";
        }
    });
})();
