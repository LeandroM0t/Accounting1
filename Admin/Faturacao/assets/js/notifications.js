const notificationCards = [...document.querySelectorAll("[data-notification]")];
const notificationFilters = [...document.querySelectorAll("[data-filter]")];
const notificationEmpty = document.getElementById("notificationEmpty");
const notificationState = window.finoraNotificationState;
const notificationActionFeedback = document.getElementById("notificationActionFeedback");
const notificationComposeDialog = document.getElementById("notificationComposeDialog");
const notificationComposeForm = document.getElementById("notificationComposeForm");
const notificationOutboxList = document.getElementById("notificationOutboxList");
const readNotificationIds = new Set(notificationState.getReadIds());
const outboundMessages = [];
let activeFilter = "all";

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
    } catch (error) {
        console.error("Finora notification read state could not be saved.", error);
        notificationActionFeedback.textContent =
            "Não foi possível guardar o estado de leitura neste navegador.";
    }
}

function renderNotifications() {
    let visibleCount = 0;

    notificationCards.forEach((card) => {
        const isRead = card.dataset.read === "true";
        const matchesFilter = activeFilter === "all"
            || (activeFilter === "read" ? isRead : !isRead);
        card.hidden = !matchesFilter;
        if (matchesFilter) visibleCount += 1;
    });

    notificationEmpty.hidden = visibleCount > 0;
}

function markNotificationRead(card) {
    card.dataset.read = "true";
    readNotificationIds.add(card.dataset.notificationId);
    updateCardReadState(card);
}

function updateNotificationLanguage() {
    notificationCards.forEach(updateCardReadState);
}

function renderOutboundMessages() {
    if (!outboundMessages.length) return;
    notificationOutboxList.replaceChildren(...outboundMessages.map((message) => {
        const card = document.createElement("article");
        card.className = "outbound-message";
        const heading = document.createElement("h3");
        heading.textContent = message.subject;
        const meta = document.createElement("p");
        meta.className = "outbound-message-meta";
        meta.textContent = `${message.recipients} · ${message.channel} · ${message.createdAt}`;
        const copy = document.createElement("p");
        copy.textContent = message.body;
        const status = document.createElement("span");
        status.textContent = "Preparada localmente — não enviada";
        card.append(heading, meta, copy, status);
        return card;
    }));
}

notificationCards.forEach((card) => {
    if (readNotificationIds.has(card.dataset.notificationId)) card.dataset.read = "true";
    updateCardReadState(card);
});
persistReadState();

notificationFilters.forEach((button) => {
    button.addEventListener("click", () => {
        activeFilter = button.dataset.filter;
        notificationFilters.forEach((filter) => {
            const isActive = filter === button;
            filter.classList.toggle("is-active", isActive);
            filter.setAttribute("aria-pressed", String(isActive));
        });
        renderNotifications();
    });
});

document.getElementById("markAllNotificationsRead").addEventListener("click", () => {
    notificationCards.forEach(markNotificationRead);
    renderNotifications();
    persistReadState();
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
notificationComposeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!notificationComposeForm.reportValidity()) return;
    const channel = document.getElementById("notificationChannel");
    outboundMessages.unshift({
        recipients: document.getElementById("notificationRecipients").value.trim(),
        channel: channel.selectedOptions[0].textContent,
        subject: document.getElementById("notificationSubject").value.trim(),
        body: document.getElementById("notificationMessage").value.trim(),
        createdAt: new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            dateStyle: "short",
            timeStyle: "short",
        }).format(new Date()),
    });
    renderOutboundMessages();
    notificationComposeForm.reset();
    notificationComposeDialog.close();
    notificationActionFeedback.textContent =
        "Mensagem registada nesta sessão. O serviço de entrega ainda não está ligado.";
});
document.getElementById("notificationList").addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("[data-mark-read]");
    const card = button?.closest("[data-notification]");
    if (!card || card.dataset.read === "true") return;
    markNotificationRead(card);
    renderNotifications();
    persistReadState();
});

document.addEventListener("finora:languagechange", updateNotificationLanguage);
renderNotifications();
