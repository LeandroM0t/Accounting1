(() => {
    const reportRows = document.getElementById("reportRows");
    const reportStatus = document.getElementById("reportStatus");
    const reportEmpty = document.getElementById("reportEmpty");
    const reportLoadMore = document.getElementById("reportLoadMore");
    const reportSearch = document.getElementById("reportSearch");
    const reportCount = document.getElementById("reportCount");
    const events = [];
    let nextCursor = null;
    let hasMore = false;
    let isLoading = false;

    const actionLabels = {
        created: "Registo criado",
        updated: "Registo actualizado",
        deleted: "Registo eliminado",
        "workflow.created": "Workflow criado",
        "workflow.updated": "Workflow actualizado",
        "workflow.activated": "Workflow activado",
        "workflow.paused": "Workflow pausado",
        "workflow.deleted": "Workflow eliminado",
        "workflow.tested": "Workflow testado",
        "workflow.executed": "Workflow executado",
        "workflow.task.completed": "Tarefa de workflow concluída"
    };

    const resourceLabels = {
        companies: "Empresa",
        clients: "Cliente",
        products: "Produto",
        invoices: "Factura",
        users: "Utilizador",
        profiles: "Perfil de acesso",
        "client-users": "Utilizador de cliente",
        workflows: "Workflow",
        workflow_tasks: "Tarefa de workflow"
    };

    function translate(value) {
        return window.finoraTranslate?.(value) || value;
    }

    function formatDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);
        return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(date);
    }

    function actionText(event) {
        const action = translate(actionLabels[event.action] || event.action);
        const resource = translate(resourceLabels[event.resourceType] || event.resourceType);
        return event.resourceId
            ? `${action} · ${resource} ${event.resourceId}`
            : `${action} · ${resource}`;
    }

    function render() {
        const query = reportSearch.value.trim().toLocaleLowerCase();
        const matching = events.filter((event) => {
            const text = [event.actorName, actionText(event), event.occurredAt]
                .join(" ").toLocaleLowerCase();
            return text.includes(query);
        });

        reportRows.replaceChildren();
        matching.forEach((event) => {
            const row = document.createElement("tr");
            const nameCell = document.createElement("td");
            const name = document.createElement("strong");
            name.textContent = event.actorName || "Utilizador removido";
            nameCell.append(name);
            const actionCell = document.createElement("td");
            actionCell.textContent = actionText(event);
            const timeCell = document.createElement("td");
            const time = document.createElement("time");
            time.dateTime = event.occurredAt;
            time.textContent = formatDate(event.occurredAt);
            timeCell.append(time);
            row.append(nameCell, actionCell, timeCell);
            reportRows.append(row);
        });

        reportCount.textContent = String(matching.length);
        reportEmpty.hidden = matching.length > 0;
        reportEmpty.textContent = events.length > 0
            ? translate("Não foram encontrados resultados.")
            : translate("Ainda não existem ações registadas.");
        reportLoadMore.hidden = !hasMore || query.length > 0;
        reportStatus.hidden = true;
    }

    async function loadReport(append = false) {
        if (isLoading) return;
        isLoading = true;
        reportStatus.hidden = false;
        reportStatus.textContent = translate("A carregar relatório…");
        reportLoadMore.disabled = true;

        try {
            const query = new URLSearchParams({ take: "50" });
            if (append && nextCursor !== null) query.set("before", String(nextCursor));
            const response = await window.finoraApi.request(`/history?${query}`);
            if (!Array.isArray(response.data)) {
                throw new Error("O servidor devolveu o relatório num formato inválido.");
            }
            events.push(...response.data);
            hasMore = Boolean(response.hasMore);
            nextCursor = response.nextCursor ?? null;
            render();
        } catch (error) {
            reportStatus.hidden = false;
            reportStatus.textContent = error.message;
        } finally {
            isLoading = false;
            reportLoadMore.disabled = false;
        }
    }

    reportSearch.addEventListener("input", render);
    reportLoadMore.addEventListener("click", () => loadReport(true));
    document.addEventListener("finora:languagechange", render);
    window.finoraAuth.ready.then((user) => {
        if (user) loadReport();
    });
})();
