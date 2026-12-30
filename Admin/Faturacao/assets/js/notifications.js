let notificationCards = [...document.querySelectorAll("[data-notification]")];
const notificationFilters = [...document.querySelectorAll("[data-filter]")];
const notificationEmpty = document.getElementById("notificationEmpty");
const notificationState = window.finoraNotificationState;
const notificationActionFeedback = document.getElementById("notificationActionFeedback");
const notificationComposeDialog = document.getElementById("notificationComposeDialog");
const notificationComposeForm = document.getElementById("notificationComposeForm");
const notificationSuccessDialog = document.getElementById("notificationSuccessDialog");
const notificationSuccessTitle = document.getElementById("notificationSuccessTitle");
const notificationDetailDialog = document.getElementById("notificationDetailDialog");
const notificationDetailTitle = document.getElementById("notificationDetailTitle");
const notificationDetailContext = document.getElementById("notificationDetailContext");
const notificationDetailMessage = document.getElementById("notificationDetailMessage");
const notificationDetailMeta = document.getElementById("notificationDetailMeta");
const notificationOutboxList = document.getElementById("notificationOutboxList");
const outboundMessageEmpty = document.getElementById("outboundMessageEmpty");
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
let outboundCards = [];
let outboundMessagesLoaded = false;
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
    if (card.hasAttribute("data-inbox-notification")) {
        const icon = card.querySelector(".notification-card-icon");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        if (isRead) {
            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("cx", "12");
            circle.setAttribute("cy", "12");
            circle.setAttribute("r", "9");
            const check = document.createElementNS("http://www.w3.org/2000/svg", "path");
            check.setAttribute("d", "m7.5 12.5 3 3 6-7");
            svg.append(circle, check);
        } else {
            const bell = document.createElementNS("http://www.w3.org/2000/svg", "path");
            bell.setAttribute(
                "d", "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
            );
            svg.append(bell);
        }
        icon.replaceChildren(svg);
    }
}

function openNotificationDetails(card) {
    const isOutbox = Boolean(card.dataset.outboundMessageId);
    const subject = card.dataset.messageSubject || card.querySelector("h2")?.textContent || "Mensagem";
    const body = card.dataset.messageBody
        || card.querySelector(".notification-card-copy > p")?.textContent
        || "";
    const createdAt = card.dataset.messageCreatedAt
        || card.querySelector("time")?.dateTime
        || "";
    const channel = card.dataset.messageChannel;
    const deliveryStatus = card.dataset.messageDeliveryStatus;
    const recipients = card.dataset.messageRecipients;
    notificationDetailTitle.textContent = subject;
    notificationDetailContext.textContent = translate(
        isOutbox ? "Detalhes da mensagem enviada" : "Detalhes da notificação recebida",
    );
    notificationDetailMessage.textContent = body;
    notificationDetailMeta.replaceChildren();

    const details = [];
    if (isOutbox && recipients) details.push([translate("Destinatários"), recipients]);
    if (isOutbox && channel) {
        details.push([
            translate("Canal"),
            translate(channel === "email" ? "E-mail" : "Notificação na aplicação"),
        ]);
    }
    if (deliveryStatus) {
        const labels = {
            recorded: "Registada",
            queued: "A aguardar envio",
            delivered: "Entregue",
            failed: "Falhou",
            partially_sent: "Entrega parcial",
        };
        details.push([translate("Estado"), translate(labels[deliveryStatus] || "Estado desconhecido")]);
    } else if (!isOutbox) {
        details.push([
            translate("Estado"),
            translate(card.dataset.read === "true" ? "Lida" : "Não lida"),
        ]);
    }
    if (createdAt) {
        const date = new Date(createdAt);
        details.push([
            translate("Data"),
            Number.isNaN(date.getTime())
                ? createdAt
                : new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
                    dateStyle: "long",
                    timeStyle: "short",
                }).format(date),
        ]);
    } else {
        const timeText = card.querySelector(".notification-card-meta")?.textContent;
        if (timeText) details.push([translate("Data"), timeText]);
    }

    details.forEach(([label, value]) => {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = value;
        notificationDetailMeta.append(term, description);
    });

    if (!notificationDetailDialog.open) notificationDetailDialog.showModal();
    if (!isOutbox && card.dataset.read !== "true") markInboxCardRead(card);
}

function markInboxCardRead(card) {
    if (card.dataset.read === "true") return;
    if (card.dataset.serverNotificationId && !window.finoraAuth?.isDemo) {
        void markPersistedNotificationRead(card);
        return;
    }
    markNotificationRead(card);
    renderNotifications();
    if (persistReadState()) recordNotificationActivity("notification.read");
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
    let visibleOutboundCount = 0;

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

    outboundCards.forEach((card) => {
        const isArchived = archivedNotificationIds.has(card.dataset.notificationId);
        const matchesFilter = activeFilter === "archived" ? isArchived : !isArchived;
        const selection = card.querySelector(".notification-select");
        const archiveLabel = isArchived ? "Restaurar" : "Arquivar";
        const archiveButton = card.closest(".notification-swipe-shell")
            .querySelector(".notification-swipe-archive");
        selection.hidden = !isSelectingNotifications;
        selection.querySelector("input").checked =
            selectedNotificationIds.has(card.dataset.notificationId);
        archiveButton.querySelector(".notification-swipe-label").textContent =
            translate(archiveLabel);
        archiveButton.setAttribute(
            "aria-label", `${translate(archiveLabel)} ${card.querySelector("h2").textContent}`,
        );
        card.hidden = !matchesFilter;
        card.closest(".notification-swipe-shell").hidden = !matchesFilter;
        if (!matchesFilter) closeSwipeAction(card);
        if (matchesFilter) visibleOutboundCount += 1;
    });

    notificationEmpty.hidden = visibleCount > 0;
    if (outboundMessageEmpty) {
        outboundMessageEmpty.hidden = !outboundMessagesLoaded || visibleOutboundCount > 0;
        outboundMessageEmpty.textContent = translate(activeFilter === "archived"
            ? "Não existem mensagens arquivadas."
            : "Ainda não existem mensagens na caixa de saída.");
    }
    const visibleCards = [...notificationCards, ...outboundCards].filter((card) => !card.hidden);
    selectAllNotifications.checked = visibleCards.length > 0
        && visibleCards.every((card) => selectedNotificationIds.has(card.dataset.notificationId));
    selectAllNotifications.indeterminate = visibleCards.length > 0
        && !selectAllNotifications.checked
        && visibleCards.some((card) => selectedNotificationIds.has(card.dataset.notificationId));
    selectAllNotifications.disabled = visibleCards.length === 0;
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
        card.dataset.outboundMessageId
            ? (isArchived ? "Mensagem restaurada." : "Mensagem arquivada.")
            : (isArchived ? "Notificação restaurada." : "Notificação arquivada."),
    );
    if (!card.dataset.outboundMessageId)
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

    const hasInboxItems = notificationCards.some((card) =>
        idsToDelete.has(card.dataset.notificationId));
    const hasOutboxItems = outboundCards.some((card) =>
        idsToDelete.has(card.dataset.notificationId));
    notificationCards = notificationCards.filter((card) => {
        if (!idsToDelete.has(card.dataset.notificationId)) return true;
        card.closest(".notification-swipe-shell").remove();
        return false;
    });
    outboundCards = outboundCards.filter((card) => {
        if (!idsToDelete.has(card.dataset.notificationId)) return true;
        card.closest(".notification-swipe-shell").remove();
        return false;
    });
    isSelectingNotifications = false;
    notificationList.classList.remove("is-selecting");
    notificationOutboxList.classList.remove("is-selecting");
    notificationSelectionToolbar.hidden = true;
    toggleNotificationSelection.textContent = translate("Eliminar itens");
    persistReadState();
    renderNotifications();
    notificationActionFeedback.textContent = translate(hasOutboxItems && !hasInboxItems
        ? "Mensagens eliminadas."
        : hasOutboxItems
            ? "Mensagens e notificações eliminadas."
            : "Notificações eliminadas.");
    if (hasInboxItems) recordNotificationActivity("notifications.deleted");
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
    const selectionLabel = card.dataset.outboundMessageId
        ? "Selecionar mensagem"
        : "Selecionar notificação";
    checkbox.setAttribute(
        "aria-label", `${translate(selectionLabel)} ${card.querySelector("h2").textContent}`,
    );
    selection.append(checkbox);
    card.append(selection);
    card.tabIndex = 0;
    card.setAttribute("aria-haspopup", "dialog");
    card.setAttribute(
        "aria-label",
        `${translate("Abrir")} ${card.querySelector("h2").textContent}`,
    );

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
        isSelectingNotifications ? "Cancelar seleção" : "Eliminar itens",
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
        const selectionLabel = card.dataset.outboundMessageId
            ? "Selecionar mensagem"
            : "Selecionar notificação";
        card.querySelector(".notification-select input").setAttribute(
            "aria-label", `${translate(selectionLabel)} ${title}`,
        );
    });
    if (outboundMessagesLoaded) renderOutboundMessages();
}

function renderOutboundMessages() {
    outboundMessagesLoaded = true;
    notificationOutboxList.replaceChildren(outboundMessageEmpty);
    outboundCards = [];
    outboundMessages.forEach((message) => {
        const card = document.createElement("article");
        card.className = "notification-card";
        card.dataset.notification = "";
        card.dataset.notificationId = `outbox:${message.id}`;
        card.dataset.outboundMessageId = String(message.id);
        card.dataset.read = "true";
        card.dataset.messageSubject = message.subject;
        card.dataset.messageBody = message.body;
        card.dataset.messageCreatedAt = message.createdAt;
        card.dataset.messageRecipients = message.recipients;
        card.dataset.messageChannel = message.channel;
        card.dataset.messageDeliveryStatus = message.deliveryStatus;
        const icon = document.createElement("span");
        icon.className = "notification-card-icon";
        icon.setAttribute("aria-hidden", "true");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        const iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        iconPath.setAttribute(
            "d",
            message.channel === "email"
                ? "M3 6h18v12H3zM3 7l9 7 9-7"
                : "M4 5h16v12H9l-5 4zM8 10h8M8 13h5",
        );
        svg.append(iconPath);
        icon.append(svg);

        const copy = document.createElement("div");
        copy.className = "notification-card-copy";
        const heading = document.createElement("h2");
        heading.textContent = message.subject;
        const meta = document.createElement("p");
        meta.className = "notification-card-meta";
        const channel = message.channel === "email" ? "E-mail" : "Notificação na aplicação";
        const createdAt = new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            dateStyle: "short",
            timeStyle: "short",
        }).format(new Date(message.createdAt));
        meta.textContent = `${message.recipients} · ${channel} · ${createdAt}`;
        const detail = document.createElement("p");
        detail.textContent = message.body;
        copy.append(heading, detail, meta);

        const status = document.createElement("span");
        status.className = "notification-card-status";
        const statusLabels = {
            recorded: "Registada",
            queued: "A aguardar envio",
            delivered: "Entregue",
            failed: "Falhou",
            partially_sent: "Entrega parcial",
        };
        status.textContent = translate(statusLabels[message.deliveryStatus] || "Estado desconhecido");
        card.append(icon, copy, status);
        notificationOutboxList.insertBefore(card, outboundMessageEmpty);
        if (setupNotificationCard(card)) outboundCards.push(card);
    });
    renderNotifications();
}

function createInboxNotification(notification) {
    const card = document.createElement("article");
    card.className = "notification-card";
    card.dataset.notification = "";
    card.dataset.inboxNotification = "";
    card.dataset.serverNotificationId = notification.id;
    card.dataset.notificationId = notification.id;
    card.dataset.read = notification.readAt ? "true" : "false";
    card.dataset.messageSubject = notification.subject || "Notificação";
    card.dataset.messageBody = notification.message;
    card.dataset.messageCreatedAt = notification.createdAt;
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
        notificationList.querySelectorAll("[data-server-notification-id]").forEach((card) => {
            card.closest(".notification-swipe-shell")?.remove();
            card.remove();
        });
        notificationCards = [];
        const response = await window.finoraApi.request("/notifications");
        if (!Array.isArray(response.data))
            throw new Error("O servidor devolveu notificações num formato inválido.");
        response.data.forEach((notification) => {
            addInboxNotification(notification);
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

function addInboxNotification(notification, prepend = false) {
    if (notificationCards.some((card) => card.dataset.serverNotificationId === notification.id))
        return false;

    const card = createInboxNotification(notification);
    const firstCard = notificationCards[0]?.closest(".notification-swipe-shell");
    notificationList.insertBefore(card, prepend && firstCard ? firstCard : notificationEmpty);
    if (prepend) notificationCards.unshift(card);
    else notificationCards.push(card);
    setupNotificationCard(card);
    updateCardReadState(card);
    if (prepend) {
        const shell = card.closest(".notification-swipe-shell");
        shell.classList.add("notification-arriving");
        shell.addEventListener("animationend", () => {
            shell.classList.remove("notification-arriving");
        }, { once: true });
        window.setTimeout(() => shell.classList.remove("notification-arriving"), 600);
    }
    if (notification.readAt) readNotificationIds.add(notification.id);
    return true;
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
    notificationOutboxList.classList.toggle("is-selecting", isSelectingNotifications);
    notificationSelectionToolbar.hidden = !isSelectingNotifications;
    toggleNotificationSelection.textContent = translate(isSelectingNotifications
        ? "Cancelar seleção"
        : "Eliminar itens");
    notificationCards.forEach(closeSwipeAction);
    outboundCards.forEach(closeSwipeAction);
    renderNotifications();
});
selectAllNotifications.addEventListener("change", () => {
    [...notificationCards, ...outboundCards].filter((card) => !card.hidden).forEach((card) => {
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
document.getElementById("closeNotificationDetail").addEventListener("click", () => {
    notificationDetailDialog.close();
});
document.getElementById("dismissNotificationDetail").addEventListener("click", () => {
    notificationDetailDialog.close();
});
notificationDetailDialog.addEventListener("click", (event) => {
    if (event.target === notificationDetailDialog) notificationDetailDialog.close();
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
        notificationSuccessTitle.textContent = translate(response.data.channel === "email"
            ? "E-mail enviado com sucesso"
            : "A sua notificação foi enviada");
        notificationSuccessDialog.showModal();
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
const handleNotificationCardClick = (event) => {
    if (!(event.target instanceof Element)) return;
    const actionButton = event.target.closest("[data-notification-action]");
    if (actionButton) {
        const card = actionButton.closest(".notification-swipe-shell")
            ?.querySelector("[data-notification]");
        if (card && actionButton.dataset.notificationAction === "archive") archiveNotification(card);
        else if (card) deleteNotifications([card.dataset.notificationId]);
        return;
    }
    const card = event.target.closest("[data-notification]");
    if (!card) return;
    if (event.target.closest("[data-mark-read]")) {
        markInboxCardRead(card);
        return;
    }
    if (event.target.closest("button, input, label, a") || isSelectingNotifications) return;
    if (card.classList.contains("is-swiped")) {
        closeSwipeAction(card);
        return;
    }
    openNotificationDetails(card);
};
notificationList.addEventListener("click", handleNotificationCardClick);
notificationOutboxList.addEventListener("click", handleNotificationCardClick);
const handleNotificationCardKeydown = (event) => {
    if (!(event.target instanceof Element)
        || (event.key !== "Enter" && event.key !== " ")
        || isSelectingNotifications) return;
    const card = event.target.closest("[data-notification]");
    if (event.target !== card) return;
    event.preventDefault();
    if (card.classList.contains("is-swiped")) {
        closeSwipeAction(card);
        return;
    }
    openNotificationDetails(card);
};
notificationList.addEventListener("keydown", handleNotificationCardKeydown);
notificationOutboxList.addEventListener("keydown", handleNotificationCardKeydown);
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
const handleNotificationSelectionChange = (event) => {
    if (!(event.target instanceof HTMLInputElement)
        || !event.target.matches(".notification-select input")) return;
    const card = event.target.closest("[data-notification]");
    if (event.target.checked) selectedNotificationIds.add(card.dataset.notificationId);
    else selectedNotificationIds.delete(card.dataset.notificationId);
    renderNotifications();
};
notificationList.addEventListener("change", handleNotificationSelectionChange);
notificationOutboxList.addEventListener("change", handleNotificationSelectionChange);
const handleNotificationCardBackgroundClick = (event) => {
    if (!(event.target instanceof Element) || event.target.closest("button, input, label")) return;
    const card = event.target.closest("[data-notification]");
    if (card?.classList.contains("is-swiped")) closeSwipeAction(card);
};
notificationList.addEventListener("click", handleNotificationCardBackgroundClick);
notificationOutboxList.addEventListener("click", handleNotificationCardBackgroundClick);

document.addEventListener("finora:languagechange", updateNotificationLanguage);
window.addEventListener("finora:notificationcreated", (event) => {
    const notification = event.detail;
    if (!notification || typeof notification.id !== "string") {
        console.error("Finora received an invalid real-time notification.");
        return;
    }
    if (!addInboxNotification(notification, true)) return;
    persistReadState();
    renderNotifications();
});
window.addEventListener("finora:notificationsrefreshrequest", () => {
    void loadInboxNotifications();
});
renderNotifications();
window.finoraAuth?.ready.then((user) => {
    if (user) {
        void loadInboxNotifications();
        void loadOutboundMessages();
    }
});
