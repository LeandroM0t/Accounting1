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
    const areaLabels = {
        companies: "Empresas",
        clients: "Clientes",
        products: "Produtos",
        invoices: "Faturação",
        users: "Utilizadores e permissões",
        profiles: "Utilizadores e permissões",
        "client-users": "Portal de clientes",
        workflows: "Workflows",
        workflow_tasks: "Workflows"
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
        return translate(actionLabels[event.action] || event.action);
    }

    function areaText(event) {
        return translate(areaLabels[event.resourceType] || "Aplicação");
    }

    function workText(event) {
        const resource = translate(resourceLabels[event.resourceType] || event.resourceType || "Registo");
        return event.resourceId ? `${resource} #${event.resourceId}` : resource;
    }

    function resultText(event) {
        return translate(event.result === "success" ? "Concluído" : event.result || "Não indicado");
    }

    function render() {
        const query = reportSearch.value.trim().toLocaleLowerCase();
        const matching = events.filter((event) => {
            const text = [
                event.actorName,
                event.actorUserId,
                actionText(event),
                areaText(event),
                workText(event),
                resultText(event),
                event.occurredAt
            ]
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
            if (event.actorUserId !== null && event.actorUserId !== undefined) {
                const userId = document.createElement("small");
                userId.className = "report-user-id";
                userId.textContent = `ID ${event.actorUserId}`;
                nameCell.append(userId);
            }
            const actionCell = document.createElement("td");
            actionCell.textContent = actionText(event);
            const areaCell = document.createElement("td");
            areaCell.textContent = areaText(event);
            const workCell = document.createElement("td");
            workCell.textContent = workText(event);
            const resultCell = document.createElement("td");
            resultCell.textContent = resultText(event);
            const timeCell = document.createElement("td");
            const time = document.createElement("time");
            time.dateTime = event.occurredAt;
            time.textContent = formatDate(event.occurredAt);
            timeCell.append(time);
            row.append(nameCell, actionCell, areaCell, workCell, resultCell, timeCell);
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
