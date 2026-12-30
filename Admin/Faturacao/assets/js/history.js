const historyList = document.getElementById("historyList");
const historyStatus = document.getElementById("historyStatus");
const historyEmpty = document.getElementById("historyEmpty");
const historyLoadMore = document.getElementById("historyLoadMore");
const historyError = document.getElementById("historyError");
const historyErrorMessage = document.getElementById("historyErrorMessage");
const historySearch = document.getElementById("historySearch");
const clearHistoryButton = document.getElementById("clearHistoryButton");
const historyEvents = [];
let nextCursor = null;
let hasMore = false;
let isLoading = false;
let isClearing = false;
let retryAppend = false;

function translate(value) {
    return window.finoraTranslate?.(value) || value;
}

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
    "workflow.task.completed": "Tarefa de workflow concluída",
    "auth.signed_in": "Início de sessão",
    "auth.signed_out": "Fim de sessão",
    "page.viewed": "Página consultada",
    "notification.read": "Notificação marcada como lida",
    "notifications.marked_read": "Notificações marcadas como lidas",
    "notification.archived": "Notificação arquivada",
    "notification.restored": "Notificação restaurada",
    "notifications.deleted": "Notificações eliminadas"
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
    workflow_tasks: "Tarefa de workflow",
    authentication: "Sessão",
    pages: "Página",
    messages: "Mensagem",
    notifications: "Notificação"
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
    workflow_tasks: "Workflows",
    authentication: "Autenticação",
    pages: "Navegação",
    messages: "Notificações",
    notifications: "Notificações"
};

function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
        dateStyle: "medium",
        timeStyle: "medium"
    }).format(date);
}

function createHistoryEvent(event) {
    const item = document.createElement("article");
    item.className = "history-event";
    const marker = document.createElement("span");
    marker.className = "history-event-marker";
    marker.setAttribute("aria-hidden", "true");

    const copy = document.createElement("div");
    copy.className = "history-event-copy";
    const title = document.createElement("h2");
    title.textContent = translate(actionLabels[event.action] || event.action);
    const description = document.createElement("p");
    const resource = translate(resourceLabels[event.resourceType] || event.resourceType);
    const area = translate(areaLabels[event.resourceType] || "Aplicação");
    const resourceDetail = event.resourceType === "pages"
        ? `${translate("Página")}: ${event.resourceId || resource}`
        : `${translate("Registo")}: ${
            event.resourceId ? `${resource} #${event.resourceId}` : resource
        }`;
    description.textContent = `${translate("Área")}: ${area} · ${resourceDetail}`;
    const actor = document.createElement("span");
    actor.className = "history-event-actor";
    actor.textContent = event.actorUserId === null || event.actorUserId === undefined
        ? translate(event.actorName || "Utilizador removido")
        : `${translate(event.actorName || "Utilizador removido")} · ID ${event.actorUserId}`;
    const result = document.createElement("span");
    result.className = "history-event-result";
    result.textContent = translate(event.result === "success" ? "Concluído" : event.result || "Não indicado");
    copy.append(title, description, actor, result);

    const time = document.createElement("time");
    time.className = "history-event-time";
    time.dateTime = event.occurredAt;
    time.textContent = formatDate(event.occurredAt);
    item.append(marker, copy, time);
    return item;
}

function renderHistory() {
    const query = historySearch.value.trim().toLocaleLowerCase();
    const matchingEvents = historyEvents.filter((event) => {
        const searchableText = [
            translate(actionLabels[event.action] || event.action),
            translate(resourceLabels[event.resourceType] || event.resourceType),
            translate(areaLabels[event.resourceType] || "Aplicação"),
            event.resourceId,
            translate(event.actorName),
            event.actorUserId,
            event.result
        ].filter(Boolean).join(" ").toLocaleLowerCase();
        return searchableText.includes(query);
    });

    historyList.replaceChildren(...matchingEvents.map(createHistoryEvent));
    historyEmpty.hidden = matchingEvents.length > 0;
    historyEmpty.textContent = historyEvents.length > 0
        ? translate("Não foram encontrados resultados.")
        : translate("Ainda não existem actividades registadas.");
    historyLoadMore.hidden = !hasMore || query.length > 0;
    historyStatus.hidden = true;
}

async function loadHistory(append = false) {
    if (isLoading) return;
    isLoading = true;
    retryAppend = append;
    historyError.hidden = true;
    historyStatus.hidden = false;
    historyStatus.textContent = translate("A carregar histórico…");
    historyLoadMore.disabled = true;

    try {
        const query = new URLSearchParams({ take: "50" });
        if (append && nextCursor !== null) query.set("before", String(nextCursor));
        const response = await window.finoraApi.request(`/history?${query}`);
        if (!Array.isArray(response.data)) {
            throw new Error("O servidor devolveu um histórico num formato inválido.");
        }

        historyEvents.push(...response.data);
        hasMore = Boolean(response.hasMore);
        nextCursor = response.nextCursor ?? null;
        clearHistoryButton.hidden = !response.canClear;
        historyStatus.hidden = true;
        renderHistory();
    } catch (error) {
        console.error("Finora activity history could not be loaded.", error);
        historyStatus.hidden = true;
        historyErrorMessage.textContent = error.message;
        historyError.hidden = false;
        historyLoadMore.hidden = true;
    } finally {
        isLoading = false;
        historyLoadMore.disabled = false;
    }
}

historySearch.addEventListener("input", renderHistory);
historyLoadMore.addEventListener("click", () => loadHistory(true));
document.getElementById("historyRetry").addEventListener("click", () => loadHistory(retryAppend));
clearHistoryButton.addEventListener("click", async () => {
    if (clearHistoryButton.hidden || isClearing
        || !window.confirm(translate("Limpar todo o histórico de actividade desta empresa? Esta acção não pode ser desfeita."))) {
        return;
    }

    isClearing = true;
    clearHistoryButton.disabled = true;
    historyError.hidden = true;
    try {
        await window.finoraApi.request("/history", { method: "DELETE" });
        historyEvents.length = 0;
        hasMore = false;
        nextCursor = null;
        renderHistory();
        historyStatus.hidden = false;
        historyStatus.textContent = translate("O histórico foi limpo.");
    } catch (error) {
        console.error("Finora activity history could not be cleared.", error);
        historyErrorMessage.textContent = error.message;
        historyError.hidden = false;
    } finally {
        isClearing = false;
        clearHistoryButton.disabled = false;
    }
});
document.addEventListener("finora:languagechange", () => {
    const wasLoading = !historyStatus.hidden;
    renderHistory();
    if (wasLoading) {
        historyStatus.hidden = false;
        historyStatus.textContent = translate("A carregar histórico…");
    }
});

if (window.finoraAuth?.isDemo) {
    document.getElementById("historyDemoNote").hidden = false;
}

window.finoraAuth?.ready.then((user) => {
    if (user) loadHistory();
});
