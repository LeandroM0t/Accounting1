let notificationCards = [...document.querySelectorAll("[data-notification]")];
const notificationFilters = [...document.querySelectorAll("[data-filter]")];
const notificationEmpty = document.getElementById("notificationEmpty");
const notificationState = window.finoraNotificationState;
const notificationActionFeedback = document.getElementById("notificationActionFeedback");
const notificationComposeDialog = document.getElementById("notificationComposeDialog");
const notificationComposeForm = document.getElementById("notificationComposeForm");
const notificationEmailSuccessDialog = document.getElementById("notificationEmailSuccessDialog");
const notificationOutboxList = document.getElementById("notificationOutboxList");
const notificationList = document.getElementById("notificationList");
const notificationSelectionToolbar = document.getElementById("notificationSelectionToolbar");
const selectAllNotifications = document.getElementById("selectAllNotifications");
const deleteSelectedNotifications = document.getElementById("deleteSelectedNotifications");
const toggleNotificationSelection = document.getElementById("toggleNotificationSelection");
const readNotificationIds = new Set(notificationState.getReadIds());
const selectedNotificationIds = new Set();
const archivedNotificationIds = loadNotificationIds("finora.notifications.archived-ids");
const deletedNotificationIds = loadNotificationIds("finora.notifications.deleted-ids");
let outboundMessages = [];
let activeFilter = "all";
let isSelectingNotifications = false;

function loadNotificationIds(key) {
    try {
        const ids = JSON.parse(localStorage.getItem(key) || "[]");
        return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []);
    } catch (error) {
        console.error(`Finora notification state "${key}" could not be read.`, error);
        notificationActionFeedback.textContent =
            "Não foi possível carregar o estado das notificações neste navegador.";
        return new Set();
    }
}

function persistNotificationIds(key, ids) {
    try {
        localStorage.setItem(key, JSON.stringify([...ids]));
    } catch (error) {
        console.error(`Finora notification state "${key}" could not be saved.`, error);
        notificationActionFeedback.textContent =
            "Não foi possível guardar as alterações às notificações neste navegador.";
        return false;
    }
    return true;
}

function translate(value) {
    return window.finoraTranslate?.(value) || value;
}

function updateCardReadState(card) {
    const isRead = card.dataset.read === "true";
    card.classList.toggle("is-unread", !isRead);
    card.querySelector(".notification-card-status").textContent =
        translate(isRead ? "Lida" : "Não lida");
    card.querySelector("[data-mark-read]").hidden = isRead;
}

function persistReadState() {
    try {
        notificationState.setReadIds([...readNotificationIds]);
        notificationState.setUnreadCount(
            notificationCards.filter((card) => card.dataset.read !== "true").length,
        );
        notificationActionFeedback.textContent = "";
        return true;
    } catch (error) {
        console.error("Finora notification read state could not be saved.", error);
        notificationActionFeedback.textContent =
            "Não foi possível guardar o estado de leitura neste navegador.";
        return false;
    }
}

function recordNotificationActivity(action) {
    void window.finoraAuth?.recordActivity?.({ action });
}

function renderNotifications() {
    let visibleCount = 0;

    notificationCards.forEach((card) => {
        const isRead = card.dataset.read === "true";
        const isArchived = archivedNotificationIds.has(card.dataset.notificationId);
        const matchesFilter = activeFilter === "archived"
            ? isArchived
            : !isArchived && (activeFilter === "all"
                || (activeFilter === "read" ? isRead : !isRead));
        card.hidden = !matchesFilter;
        const selection = card.querySelector(".notification-select");
        selection.hidden = !isSelectingNotifications;
        selection.querySelector("input").checked =
            selectedNotificationIds.has(card.dataset.notificationId);
        const archiveLabel = isArchived ? "Restaurar" : "Arquivar";
        const archiveButton = card.closest(".notification-swipe-shell")
            .querySelector(".notification-swipe-archive");
        archiveButton.querySelector(".notification-swipe-label").textContent =
            translate(archiveLabel);
        archiveButton.setAttribute(
            "aria-label", `${translate(archiveLabel)} ${card.querySelector("h2").textContent}`,
        );
        card.closest(".notification-swipe-shell").hidden = !matchesFilter;
        if (!matchesFilter) closeSwipeAction(card);
        if (matchesFilter) visibleCount += 1;
    });

    notificationEmpty.hidden = visibleCount > 0;
    selectAllNotifications.checked = visibleCount > 0
        && [...notificationCards].filter((card) => !card.hidden)
            .every((card) => selectedNotificationIds.has(card.dataset.notificationId));
    selectAllNotifications.indeterminate = visibleCount > 0
        && !selectAllNotifications.checked
        && [...notificationCards].some((card) => !card.hidden
            && selectedNotificationIds.has(card.dataset.notificationId));
    selectAllNotifications.disabled = visibleCount === 0;
    deleteSelectedNotifications.disabled = selectedNotificationIds.size === 0;
}

function markNotificationRead(card) {
    card.dataset.read = "true";
    readNotificationIds.add(card.dataset.notificationId);
    updateCardReadState(card);
}

function closeSwipeAction(card) {
    const shell = card.closest(".notification-swipe-shell");
    card.classList.remove("is-swiped", "is-swiping");
    card.style.removeProperty("--swipe-offset");
    shell.classList.remove(
        "is-archive-revealing", "is-archive-revealed",
        "is-delete-revealing", "is-delete-revealed",
    );
    shell.querySelectorAll(".notification-swipe-action").forEach((button) => {
        button.style.opacity = "0";
        window.setTimeout(() => {
            if (shell.classList.contains("is-archive-revealing")
                || shell.classList.contains("is-archive-revealed")
                || shell.classList.contains("is-delete-revealing")
                || shell.classList.contains("is-delete-revealed")) return;
            button.hidden = true;
            button.style.removeProperty("opacity");
        }, 200);
    });
}

function archiveNotification(card) {
    const id = card.dataset.notificationId;
    const isArchived = archivedNotificationIds.has(id);
    if (isArchived) archivedNotificationIds.delete(id);
    else archivedNotificationIds.add(id);
    if (!persistNotificationIds("finora.notifications.archived-ids", archivedNotificationIds)) return;
    selectedNotificationIds.delete(id);
    renderNotifications();
    notificationActionFeedback.textContent = translate(
        isArchived ? "Notificação restaurada." : "Notificação arquivada.",
    );
    recordNotificationActivity(isArchived ? "notification.restored" : "notification.archived");
}

function deleteNotifications(ids) {
    const idsToDelete = new Set(ids);
    if (!idsToDelete.size) return;
    idsToDelete.forEach((id) => {
        deletedNotificationIds.add(id);
        archivedNotificationIds.delete(id);
        selectedNotificationIds.delete(id);
        readNotificationIds.delete(id);
    });
    if (!persistNotificationIds("finora.notifications.deleted-ids", deletedNotificationIds)
        || !persistNotificationIds("finora.notifications.archived-ids", archivedNotificationIds)) return;

    notificationCards = notificationCards.filter((card) => {
        if (!idsToDelete.has(card.dataset.notificationId)) return true;
        card.closest(".notification-swipe-shell").remove();
        return false;
    });
    isSelectingNotifications = false;
    notificationList.classList.remove("is-selecting");
    notificationSelectionToolbar.hidden = true;
    toggleNotificationSelection.textContent = translate("Eliminar notificações");
    persistReadState();
    renderNotifications();
    notificationActionFeedback.textContent = translate("Notificações eliminadas.");
    recordNotificationActivity("notifications.deleted");
}

function setupNotificationCard(card) {
    const id = card.dataset.notificationId;
    if (deletedNotificationIds.has(id)) {
        card.remove();
        return false;
    }

    const selection = document.createElement("label");
    selection.className = "notification-select";
    selection.hidden = true;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute(
        "aria-label", `${translate("Selecionar notificação")} ${card.querySelector("h2").textContent}`,
    );
    selection.append(checkbox);
    card.append(selection);

    const shell = document.createElement("div");
    shell.className = "notification-swipe-shell";
    card.before(shell);
    shell.append(card);

    const createActionIcon = (pathData) => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", pathData);
        svg.append(path);
        return svg;
    };
    const createActionLabel = (label) => {
        const span = document.createElement("span");
        span.className = "notification-swipe-label";
        span.textContent = translate(label);
        return span;
    };
    const createActionContent = (pathData, label) => {
        const content = document.createElement("span");
        content.className = "notification-swipe-action-content";
        content.append(createActionIcon(pathData), createActionLabel(label));
        return content;
    };

    const archiveButton = document.createElement("button");
    archiveButton.className = "notification-swipe-action notification-swipe-archive";
    archiveButton.type = "button";
    archiveButton.dataset.notificationAction = "archive";
    const archiveLabel = archivedNotificationIds.has(id) ? "Restaurar" : "Arquivar";
    archiveButton.append(createActionContent(
        "M3 4h18v5H3zM5 9v11h14V9M12 9v7M9 13l3 3 3-3",
        archiveLabel,
    ));
    archiveButton.setAttribute(
        "aria-label", `${translate(archiveLabel)} ${card.querySelector("h2").textContent}`,
    );
    archiveButton.hidden = true;

    const deleteButton = document.createElement("button");
    deleteButton.className = "notification-swipe-action notification-swipe-delete";
    deleteButton.type = "button";
    deleteButton.dataset.notificationAction = "delete";
    deleteButton.append(createActionContent(
        "M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3",
        "Eliminar",
    ));
    deleteButton.setAttribute(
        "aria-label", `${translate("Eliminar")} ${card.querySelector("h2").textContent}`,
    );
    deleteButton.hidden = true;
    shell.prepend(archiveButton, deleteButton);

    let pointerStart = null;
    let pointerMoved = false;
    let suppressNextClick = false;
    card.addEventListener("click", (event) => {
        if (!suppressNextClick) return;
        suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
    }, true);
    card.addEventListener("pointerdown", (event) => {
        if (isSelectingNotifications || event.target.closest("button, input, label")) return;
        pointerStart = {
            x: event.clientX,
            y: event.clientY,
            offset: card.classList.contains("is-swiped")
                ? Number.parseInt(card.style.getPropertyValue("--swipe-offset"), 10) || 0
                : 0,
        };
        pointerMoved = false;
        card.setPointerCapture(event.pointerId);
    });
    card.addEventListener("pointermove", (event) => {
        if (!pointerStart) return;
        const deltaX = event.clientX - pointerStart.x;
        const deltaY = event.clientY - pointerStart.y;
        if (Math.abs(deltaX) < 8 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
        pointerMoved = true;
        const offset = Math.max(-112, Math.min(112, pointerStart.offset + deltaX));
        const revealingArchive = offset > 8;
        const revealingDelete = offset < -8;
        shell.classList.toggle("is-archive-revealing", revealingArchive);
        shell.classList.toggle("is-delete-revealing", revealingDelete);
        shell.classList.remove("is-archive-revealed", "is-delete-revealed");
        archiveButton.hidden = !revealingArchive;
        deleteButton.hidden = !revealingDelete;
        if (revealingArchive) archiveButton.style.opacity = String(Math.min(1, offset / 48));
        if (revealingDelete) deleteButton.style.opacity = String(Math.min(1, Math.abs(offset) / 48));
        card.classList.add("is-swiping");
        card.style.setProperty("--swipe-offset", `${offset}px`);
    });
    const finishSwipe = () => {
        if (!pointerStart) return;
        if (!pointerMoved) {
            if (pointerStart.offset !== 0) closeSwipeAction(card);
            pointerStart = null;
            return;
        }
        const offset = Number.parseInt(card.style.getPropertyValue("--swipe-offset"), 10) || 0;
        card.classList.remove("is-swiping");
        if (offset >= 60) {
            card.classList.add("is-swiped");
            card.style.setProperty("--swipe-offset", "112px");
            shell.classList.remove("is-archive-revealing", "is-delete-revealing");
            shell.classList.add("is-archive-revealed");
            archiveButton.hidden = false;
            archiveButton.style.removeProperty("opacity");
            deleteButton.hidden = true;
            deleteButton.style.removeProperty("opacity");
            suppressNextClick = true;
        } else if (offset <= -60) {
            card.classList.add("is-swiped");
            card.style.setProperty("--swipe-offset", "-112px");
            shell.classList.remove("is-archive-revealing", "is-delete-revealing");
            shell.classList.add("is-delete-revealed");
            archiveButton.hidden = true;
            archiveButton.style.removeProperty("opacity");
            deleteButton.hidden = false;
            deleteButton.style.removeProperty("opacity");
            suppressNextClick = true;
        } else {
            closeSwipeAction(card);
        }
        pointerStart = null;
        pointerMoved = false;
    };
    card.addEventListener("pointerup", finishSwipe);
    card.addEventListener("pointercancel", () => {
        pointerStart = null;
        closeSwipeAction(card);
    });
    return true;
}

function updateNotificationLanguage() {
    notificationCards.forEach(updateCardReadState);
    toggleNotificationSelection.textContent = translate(
        isSelectingNotifications ? "Cancelar seleção" : "Eliminar notificações",
    );
    notificationCards.forEach((card) => {
        const title = card.querySelector("h2").textContent;
        const shell = card.closest(".notification-swipe-shell");
        const archiveButton = shell.querySelector(".notification-swipe-archive");
        const deleteButton = shell.querySelector(".notification-swipe-delete");
        const archiveLabel = archivedNotificationIds.has(card.dataset.notificationId)
            ? "Restaurar"
            : "Arquivar";
        archiveButton.querySelector(".notification-swipe-label").textContent =
            translate(archiveLabel);
        archiveButton.setAttribute("aria-label", `${translate(archiveLabel)} ${title}`);
        deleteButton.querySelector(".notification-swipe-label").textContent =
            translate("Eliminar");
        deleteButton.setAttribute("aria-label", `${translate("Eliminar")} ${title}`);
        card.querySelector(".notification-select input").setAttribute(
            "aria-label", `${translate("Selecionar notificação")} ${title}`,
        );
    });
}

function renderOutboundMessages() {
    if (!outboundMessages.length) {
        const emptyState = document.createElement("p");
        emptyState.className = "notification-demo-note";
        emptyState.textContent = "Ainda não existem mensagens registadas.";
        notificationOutboxList.replaceChildren(emptyState);
        return;
    }

    notificationOutboxList.replaceChildren(...outboundMessages.map((message) => {
        const card = document.createElement("article");
        card.className = "outbound-message";
        const heading = document.createElement("h3");
        heading.textContent = message.subject;
        const meta = document.createElement("p");
        meta.className = "outbound-message-meta";
        const channel = message.channel === "email" ? "E-mail" : "Notificação na aplicação";
        const createdAt = new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            dateStyle: "short",
            timeStyle: "short",
        }).format(new Date(message.createdAt));
        meta.textContent = `${message.recipients} · ${channel} · ${createdAt}`;
        const copy = document.createElement("p");
        copy.textContent = message.body;
        const status = document.createElement("span");
        const statusLabels = {
            recorded: "Registada",
            queued: "A aguardar envio",
            delivered: "Entregue",
            failed: "Falhou",
            partially_sent: "Entrega parcial",
        };
        status.textContent = translate(statusLabels[message.deliveryStatus] || "Estado desconhecido");
        card.append(heading, meta, copy, status);
        return card;
    }));
}

function createInboxNotification(notification) {
    const card = document.createElement("article");
    card.className = "notification-card";
    card.dataset.notification = "";
    card.dataset.serverNotificationId = notification.id;
    card.dataset.notificationId = notification.id;
    card.dataset.read = notification.readAt ? "true" : "false";
    const icon = document.createElement("span");
    icon.className = "notification-card-icon";
    icon.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const bell = document.createElementNS("http://www.w3.org/2000/svg", "path");
    bell.setAttribute("d", "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4");
    svg.append(bell);
    icon.append(svg);
    const copy = document.createElement("div");
    copy.className = "notification-card-copy";
    const heading = document.createElement("h2");
    heading.textContent = notification.subject || "Notificação";
    const detail = document.createElement("p");
    detail.textContent = notification.message;
    const time = document.createElement("time");
    time.className = "notification-card-meta";
    time.dateTime = notification.createdAt;
    time.textContent = new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(notification.createdAt));
    copy.append(heading, detail, time);
    const status = document.createElement("span");
    status.className = "notification-card-status";
    const markRead = document.createElement("button");
    markRead.className = "notification-mark-read";
    markRead.type = "button";
    markRead.dataset.markRead = "";
    markRead.textContent = translate("Marcar como lida");
    card.append(icon, copy, status, markRead);
    return card;
}

async function loadInboxNotifications() {
    if (window.finoraAuth?.isDemo) return;
    try {
        document.querySelectorAll("[data-demo-notification]").forEach((card) => {
            card.closest(".notification-swipe-shell")?.remove();
            card.remove();
        });
        notificationCards = [];
        const response = await window.finoraApi.request("/notifications");
        if (!Array.isArray(response.data))
            throw new Error("O servidor devolveu notificações num formato inválido.");
        response.data.forEach((notification) => {
            const card = createInboxNotification(notification);
            notificationList.insertBefore(card, notificationEmpty);
            notificationCards.push(card);
            setupNotificationCard(card);
            if (notification.readAt) readNotificationIds.add(notification.id);
        });
        persistReadState();
        renderNotifications();
    } catch (error) {
        console.error("Finora inbox notifications could not be loaded.", error);
        notificationActionFeedback.textContent =
            `Não foi possível carregar as notificações: ${error.message}`;
        renderNotifications();
    }
}

async function loadOutboundMessages() {
    try {
        const response = await window.finoraApi.request("/messages");
        outboundMessages = response.data;
        renderOutboundMessages();
    } catch (error) {
        console.error("Finora recorded messages could not be loaded.", error);
        notificationOutboxList.textContent =
            "Não foi possível carregar as mensagens registadas. Atualize a página ou tente novamente.";
    }
}

notificationCards.forEach((card) => {
    if (readNotificationIds.has(card.dataset.notificationId)) card.dataset.read = "true";
    updateCardReadState(card);
});
notificationCards = notificationCards.filter(setupNotificationCard);
persistReadState();

notificationFilters.forEach((button) => {
    button.addEventListener("click", () => {
        activeFilter = button.dataset.filter;
        selectedNotificationIds.clear();
        notificationFilters.forEach((filter) => {
            const isActive = filter === button;
            filter.classList.toggle("is-active", isActive);
            filter.setAttribute("aria-pressed", String(isActive));
        });
        renderNotifications();
    });
});

document.getElementById("markAllNotificationsRead").addEventListener("click", () => {
    const hasPersistedNotifications = notificationCards.some(
        (card) => card.dataset.serverNotificationId,
    );
    if (hasPersistedNotifications && !window.finoraAuth?.isDemo) {
        void markAllPersistedNotificationsRead();
        return;
    }
    const hadUnreadNotifications = notificationCards.some((card) => card.dataset.read !== "true");
    notificationCards.forEach(markNotificationRead);
    renderNotifications();
    if (persistReadState() && hadUnreadNotifications)
        recordNotificationActivity("notifications.marked_read");
});

async function markAllPersistedNotificationsRead() {
    const hadUnreadNotifications = notificationCards.some((card) => card.dataset.read !== "true");
    try {
        await window.finoraApi.request("/notifications/read-all", { method: "POST" });
        notificationCards.forEach(markNotificationRead);
        renderNotifications();
        if (persistReadState() && hadUnreadNotifications)
            recordNotificationActivity("notifications.marked_read");
    } catch (error) {
        console.error("Finora notifications could not be marked read.", error);
        notificationActionFeedback.textContent =
            `Não foi possível marcar as notificações como lidas: ${error.message}`;
    }
}

toggleNotificationSelection.addEventListener("click", () => {
    isSelectingNotifications = !isSelectingNotifications;
    selectedNotificationIds.clear();
    notificationList.classList.toggle("is-selecting", isSelectingNotifications);
    notificationSelectionToolbar.hidden = !isSelectingNotifications;
    toggleNotificationSelection.textContent = translate(isSelectingNotifications
        ? "Cancelar seleção"
        : "Eliminar notificações");
    notificationCards.forEach(closeSwipeAction);
    renderNotifications();
});
selectAllNotifications.addEventListener("change", () => {
    notificationCards.filter((card) => !card.hidden).forEach((card) => {
        const id = card.dataset.notificationId;
        if (selectAllNotifications.checked) selectedNotificationIds.add(id);
        else selectedNotificationIds.delete(id);
    });
    renderNotifications();
});
deleteSelectedNotifications.addEventListener("click", () => {
    deleteNotifications(selectedNotificationIds);
});

document.getElementById("openNotificationComposer").addEventListener("click", () => {
    notificationComposeDialog.showModal();
});
document.getElementById("closeNotificationComposer").addEventListener("click", () => {
    notificationComposeDialog.close();
});
document.getElementById("cancelNotificationComposer").addEventListener("click", () => {
    notificationComposeDialog.close();
});
notificationComposeDialog.addEventListener("click", (event) => {
    if (event.target === notificationComposeDialog) notificationComposeDialog.close();
});
notificationComposeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!notificationComposeForm.reportValidity()) return;
    const channel = document.getElementById("notificationChannel");
    const message = {
        recipients: document.getElementById("notificationRecipients").value.trim(),
        channel: channel.value,
        subject: document.getElementById("notificationSubject").value.trim(),
        body: document.getElementById("notificationMessage").value.trim(),
    };
    const submitButton = notificationComposeForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
        const response = await window.finoraApi.request("/messages", {
            method: "POST",
            body: JSON.stringify(message),
        });
        outboundMessages.unshift(response.data);
        renderOutboundMessages();
        notificationComposeForm.reset();
        notificationComposeDialog.close();
        if (response.data.channel === "email") {
            notificationActionFeedback.textContent = translate("E-mail enviado com sucesso.");
            notificationEmailSuccessDialog.showModal();
        } else {
            notificationActionFeedback.textContent =
                translate(`Notificação entregue a ${response.recipientCount} utilizador(es).`);
        }
    } catch (error) {
        console.error("Finora outgoing message could not be recorded.", error);
        notificationActionFeedback.textContent =
            `Não foi possível registar a mensagem: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }
});
document.getElementById("notificationChannel").addEventListener("change", (event) => {
    document.getElementById("notificationRecipientHelp").textContent =
        event.target.value === "email"
            ? "Separe até 10 endereços de e-mail por vírgulas."
            : "Para notificações, indique contas activas desta empresa, separadas por vírgulas.";
});
notificationList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const actionButton = event.target.closest("[data-notification-action]");
    if (actionButton) {
        const card = actionButton.closest(".notification-swipe-shell")
            ?.querySelector("[data-notification]");
        if (card && actionButton.dataset.notificationAction === "archive") archiveNotification(card);
        else if (card) deleteNotifications([card.dataset.notificationId]);
        return;
    }
    const button = event.target.closest("[data-mark-read]");
    const card = button?.closest("[data-notification]");
    if (!card || card.dataset.read === "true") return;
    if (card.dataset.serverNotificationId && !window.finoraAuth?.isDemo) {
        void markPersistedNotificationRead(card);
        return;
    }
    markNotificationRead(card);
    renderNotifications();
    if (persistReadState()) recordNotificationActivity("notification.read");
});
async function markPersistedNotificationRead(card) {
    const id = card.dataset.serverNotificationId;
    try {
        await window.finoraApi.request(`/notifications/${encodeURIComponent(id)}/read`, {
            method: "POST",
        });
        markNotificationRead(card);
        renderNotifications();
        if (persistReadState()) recordNotificationActivity("notification.read");
    } catch (error) {
        console.error("Finora notification could not be marked read.", error);
        notificationActionFeedback.textContent =
            `Não foi possível marcar a notificação como lida: ${error.message}`;
    }
}
notificationList.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement)
        || !event.target.matches(".notification-select input")) return;
    const card = event.target.closest("[data-notification]");
    if (event.target.checked) selectedNotificationIds.add(card.dataset.notificationId);
    else selectedNotificationIds.delete(card.dataset.notificationId);
    renderNotifications();
});
notificationList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || event.target.closest("button, input, label")) return;
    const card = event.target.closest("[data-notification]");
    if (card?.classList.contains("is-swiped")) closeSwipeAction(card);
});

document.addEventListener("finora:languagechange", updateNotificationLanguage);
renderNotifications();
window.finoraAuth?.ready.then((user) => {
    if (user) {
        void loadInboxNotifications();
        void loadOutboundMessages();
    }
});
