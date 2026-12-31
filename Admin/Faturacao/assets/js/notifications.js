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
let inboxInitialLoadComplete = false;
let notificationRecipientUsers = [];
let notificationRecipientProfiles = [];
let notificationRecipientCompanies = [];
let notificationAttachments = [];
let notificationAttachmentReadsPending = 0;
const notificationEmojiCategories = {
    smileys: ["😀","😃","😄","😁","😆","😅","😂","🤣","😊","😇","🙂","🙃","😉","😌","😍","🥰","😘","😗","😙","😚","😋","😛","😝","😜","🤪","🤨","🧐","🤓","😎","🥳","😏","😒","😞","😔","😟","😕","🙁","☹️","😣","😖","😫","😩","🥺","😢","😭","😤","😠","😡","🤬","🤯","😳","🥵","🥶","😱","😨","😰","😥","😓","🤗","🤔","🤭","🤫","🤥","😶","😐","😑","😬","🙄","😮","😯","😲","🥱","😴","🤤","😪","😵","🤐","🥴","🤢","🤮","🤧","😷","🤒","🤕"],
    gestures: ["👍","👎","👌","🤌","🤏","✌️","🤞","🤟","🤘","🤙","👈","👉","👆","👇","☝️","✋","🤚","🖐️","🖖","👋","🤝","👏","🙌","👐","🤲","🙏","✍️","💪","🦾","🦿","🫶","🫱","🫲","🫳","🫴","👊","🤛","🤜","👆","👇","👈","👉","☝️","👋","🤙","🖕","💅"],
    people: ["👶","🧒","👦","👧","🧑","👨","👩","🧓","👴","👵","👨‍💼","👩‍💼","👨‍🎓","👩‍🎓","👨‍⚕️","👩‍⚕️","👨‍🍳","👩‍🍳","👨‍🔧","👩‍🔧","👨‍🏭","👩‍🏭","👨‍💻","👩‍💻","👨‍🎤","👩‍🎤","👨‍🎨","👩‍🎨","👨‍✈️","👩‍✈️","🕵️","💃","🕺","👯","👫","👬","👭","👪","🤰","🤱","🧑‍🍼","👼","🎅","🤶","🧙","🧚","🧛","🧜","🧝","🧞","🧟"],
    animals: ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐻‍❄️","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🙈","🙉","🙊","🐔","🐧","🐦","🐤","🦆","🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝","🐛","🦋","🐌","🐞","🐜","🪲","🪳","🦟","🦗","🕷️","🦂","🐢","🐍","🦎","🦖","🦕","🐙","🦑","🦐","🦞","🦀","🐡","🐠","🐟","🐬","🐳","🐋","🦈","🐊","🐅","🐆","🦓","🦍","🦧","🦣","🐘","🦛","🦏","🐪","🐫","🦒","🦘","🐃","🐂","🐄","🐎","🐖","🐏","🐑","🦙","🐐","🦌","🐕","🐩","🦮","🐕‍🦺","🐈","🐈‍⬛","🪶","🦚","🦜","🦢","🦩","🕊️","🐇","🦝","🦨","🦦","🦥","🐁","🐀","🐿️","🦔"],
    food: ["🍎","🍐","🍊","🍋","🍌","🍉","🍇","🍓","🫐","🍈","🍒","🍑","🥭","🍍","🥥","🥝","🍅","🍆","🥑","🥦","🥬","🥒","🌶️","🫑","🌽","🥕","🫒","🧄","🧅","🥔","🍠","🥐","🥯","🍞","🥖","🥨","🧀","🥚","🍳","🧈","🥞","🧇","🥓","🥩","🍗","🍖","🦴","🌭","🍔","🍟","🍕","🥪","🥙","🧆","🌮","🌯","🫔","🥗","🥘","🫕","🥫","🍝","🍜","🍲","🍛","🍣","🍱","🥟","🦪","🍤","🍙","🍚","🍘","🍥","🥠","🥮","🍢","🍡","🍧","🍨","🍦","🥧","🧁","🍰","🎂","🍮","🍭","🍬","🍫","🍿","🍩","🍪","🌰","🥜","🍯","🥛","🍼","☕","🫖","🍵","🥤","🧋","🍺","🍻","🥂","🍷","🥃","🍸","🍹","🧉","🧃","🧊","🍾"],
    objects: ["⌚","📱","💻","⌨️","🖥️","🖨️","🖱️","🖲️","🕹️","🗜️","💽","💾","💿","📀","📷","📸","📹","🎥","📽️","🎞️","📞","☎️","📟","📺","📻","🎙️","🎚️","🎛️","🧭","⏱️","⏲️","⏰","🕰️","⌛","⏳","📡","🔋","🔌","💡","🔦","🕯️","🧯","🛢️","💸","💵","💴","💶","💷","🪙","💳","🧾","💰","💼","📈","📉","📊","🛍️","🎒","👝","👛","👜","💄","💍","💎","🔇","🔈","🔉","🔊","📢","📣","📯","🔔","🔕","🎵","🎶","🎼","🎧","🎤","🎹","🥁","🪘","🎸","🎺","🎷","🪗","🎻","📔","📕","📖","📗","📘","📙","📚","📓","📒","📃","📜","📄","📰","🗞️","📑","🔖","🏷️","✉️","📧","📨","📩","📤","📥","📦","📫","📪","📬","📭","📮","🗳️","✏️","✒️","🖋️","🖊️","🖌️","🖍️","📝","📌","📍","🔗","📎","🖇️","📏","📐","✂️","🗃️","🗄️","🗑️","🔒","🔓","🔏","🔐","🔑","🗝️","🔨","🪓","⛏️","⚒️","🛠️","🗡️","⚔️","🔫","🪃","🏹","🛡️","🪚","🔧","🪛","🔩","⚙️","🗜️","⚖️","🦯","🔗","⛓️","🧰","🧲","🪜","⚗️","🧪","🧫","🧬","🔬","🔭","📡","💉","🩸","💊","🩹","🩼","🩻","🚪","🛗","🪞","🪟","🛏️","🛋️","🪑","🚽","🪠","🚿","🛁","🧴","🧷","🧹","🧺","🧻","🧼","🧽","🧯","🛒","🚬","⚰️","⚱️","🗿","🪦"],
    symbols: ["❤️","🧡","💛","💚","💙","💜","🤎","🖤","🤍","💔","❤️‍🔥","❤️‍🩹","❣️","💕","💞","💓","💗","💖","💘","💝","💟","☮️","✝️","☪️","🕉️","☸️","✡️","🔯","🕎","☯️","☦️","🛐","⛎","♈","♉","♊","♋","♌","♍","♎","♏","♐","♑","♒","♓","🆔","⚛️","🉑","☢️","☣️","📴","📳","🈶","🈚","🈸","🈺","🈷️","✴️","🆚","💮","🉐","㊙️","㊗️","🈴","🈵","🈹","🈲","🅰️","🅱️","🆎","🆑","🅾️","🆘","❌","⭕","🛑","⛔","📛","🚫","💯","💢","♨️","🚷","🚯","🚳","🚱","🔞","📵","🚭","❗","❓","‼️","⁉️","❕","❔","〰️","➰","➿","〽️","⚠️","🚸","🔱","⚜️","🔰","♻️","✅","🟢","🟡","🟠","🔴","🟣","🔵","⚫","⚪","🟤","⬛","⬜","◼️","◻️","◾","◽","▪️","▫️","🔶","🔷","🔸","🔹","🔺","🔻","💠","🔘","🔳","🔲","🏧","🚾","♿","🅿️","🛗","🛜","↗️","➡️","↘️","⬇️","↙️","⬅️","↖️","↕️","↔️","↩️","↪️","⤴️","⤵️","🔄","🔃","🔀","🔁","🔂","▶️","⏩","⏭️","⏯️","◀️","⏪","⏮️","🔼","⏫","🔽","⏬","⏸️","⏹️","⏺️","⏏️","🎦","🔅","🔆","➕","➖","➗","✖️","🟰","♾️","💲","©️","®️","™️","〽️"],
    flags: ["🏁","🚩","🎌","🏴","🏳️","🏳️‍🌈","🏳️‍⚧️","🏴‍☠️","🇦🇴","🇧🇷","🇵🇹","🇺🇸","🇬🇧","🇫🇷","🇩🇪","🇪🇸","🇮🇹","🇳🇱","🇧🇪","🇨🇭","🇨🇦","🇲🇽","🇦🇷","🇨🇱","🇨🇴","🇵🇪","🇨🇳","🇯🇵","🇰🇷","🇮🇳","🇿🇦","🇳🇬","🇰🇪","🇪🇬","🇲🇦","🇩🇿","🇹🇳","🇸🇳","🇲🇿","🇨🇻","🇬🇦","🇨🇬","🇨🇩","🇦🇺","🇳🇿","🇷🇺","🇺🇦","🇵🇱","🇸🇪","🇳🇴","🇩🇰","🇫🇮","🇮🇸","🇮🇪","🇬🇷","🇹🇷","🇸🇦","🇦🇪","🇮🇱","🇪🇬","🇹🇭","🇻🇳","🇮🇩","🇲🇾","🇸🇬","🇵🇭","🇳🇿"]
};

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

    const attachmentSection = document.getElementById("notificationDetailAttachments");
    attachmentSection.replaceChildren();
    let attachments = [];
    try {
        attachments = JSON.parse(card.dataset.messageAttachments || "[]");
    } catch (error) {
        console.error("Finora notification attachments could not be read.", error);
    }
    attachmentSection.hidden = attachments.length === 0;
    if (attachments.length > 0) {
        const heading = document.createElement("h3");
        heading.textContent = translate("Ficheiros enviados");
        attachmentSection.append(heading);
        attachments.forEach((attachment) => {
            const item = document.createElement("div");
            item.className = "notification-detail-attachment";
            const dataUrl = `data:${attachment.contentType};base64,${attachment.base64}`;
            if (String(attachment.contentType).startsWith("image/")) {
                const image = document.createElement("img");
                image.src = dataUrl;
                image.alt = attachment.name;
                item.append(image);
            }
            const link = document.createElement("a");
            link.href = dataUrl;
            link.download = attachment.name;
            link.textContent = attachment.name;
            item.append(link);
            attachmentSection.append(item);
        });
    }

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
        card.classList.toggle("is-selection-mode", isSelectingNotifications);
        const isRead = card.dataset.read === "true";
        const isArchived = archivedNotificationIds.has(card.dataset.notificationId);
        const matchesFilter = activeFilter === "archived"
            ? isArchived
            : !isArchived && (activeFilter === "all"
                || (activeFilter === "read" ? isRead : !isRead));
        card.hidden = !matchesFilter;
        const selection = card.querySelector(".notification-select");
        if (selection) {
            selection.hidden = !isSelectingNotifications;
            const input = selection.querySelector("input");
            if (input) input.checked = selectedNotificationIds.has(card.dataset.notificationId);
        }
        const archiveLabel = isArchived ? "Restaurar" : "Arquivar";
        const shell = card.closest(".notification-swipe-shell");
        if (!shell) return;
        const archiveButton = shell.querySelector(".notification-swipe-archive");
        if (!archiveButton) return;
        const archiveLabelElement = archiveButton.querySelector(".notification-swipe-label");
        if (archiveLabelElement) archiveLabelElement.textContent = translate(archiveLabel);
        const title = card.querySelector("h2")?.textContent || "";
        if (title) archiveButton.setAttribute("aria-label", `${translate(archiveLabel)} ${title}`);
        shell.hidden = !matchesFilter;
        if (!matchesFilter) closeSwipeAction(card);
        if (matchesFilter) visibleCount += 1;
    });

    outboundCards.forEach((card) => {
        card.classList.toggle("is-selection-mode", isSelectingNotifications);
        const isArchived = archivedNotificationIds.has(card.dataset.notificationId);
        const matchesFilter = activeFilter === "archived" ? isArchived : !isArchived;
        const selection = card.querySelector(".notification-select");
        const archiveLabel = isArchived ? "Restaurar" : "Arquivar";
        const shell = card.closest(".notification-swipe-shell");
        if (!shell) return;
        const archiveButton = shell.querySelector(".notification-swipe-archive");
        if (!archiveButton) return;
        if (selection) {
            selection.hidden = !isSelectingNotifications;
            const input = selection.querySelector("input");
            if (input) input.checked = selectedNotificationIds.has(card.dataset.notificationId);
        }
        const archiveLabelElement = archiveButton.querySelector(".notification-swipe-label");
        if (archiveLabelElement) archiveLabelElement.textContent = translate(archiveLabel);
        const title = card.querySelector("h2")?.textContent || "";
        if (title) archiveButton.setAttribute("aria-label", `${translate(archiveLabel)} ${title}`);
        card.hidden = !matchesFilter;
        const outboundShell = card.closest(".notification-swipe-shell");
        if (outboundShell) outboundShell.hidden = !matchesFilter;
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
    if (!shell) return;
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
        card.closest(".notification-swipe-shell")?.remove();
        card.remove();
        return false;
    });
    outboundCards = outboundCards.filter((card) => {
        if (!idsToDelete.has(card.dataset.notificationId)) return true;
        card.closest(".notification-swipe-shell")?.remove();
        card.remove();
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
    selection.hidden = !isSelectingNotifications;
    card.classList.toggle("is-selection-mode", isSelectingNotifications);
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
        const archiveButton = shell?.querySelector(".notification-swipe-archive");
        const deleteButton = shell?.querySelector(".notification-swipe-delete");
        const archiveLabel = archivedNotificationIds.has(card.dataset.notificationId)
            ? "Restaurar"
            : "Arquivar";
        archiveButton?.querySelector(".notification-swipe-label") &&
            (archiveButton.querySelector(".notification-swipe-label").textContent = translate(archiveLabel));
        archiveButton?.setAttribute("aria-label", `${translate(archiveLabel)} ${title}`);
        deleteButton?.querySelector(".notification-swipe-label") &&
            (deleteButton.querySelector(".notification-swipe-label").textContent = translate("Eliminar"));
        deleteButton?.setAttribute("aria-label", `${translate("Eliminar")} ${title}`);
        const selectionLabel = card.dataset.outboundMessageId
            ? "Selecionar mensagem"
            : "Selecionar notificação";
        card.querySelector(".notification-select input")?.setAttribute(
            "aria-label", `${translate(selectionLabel)} ${title}`);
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
        card.dataset.messageAttachments = JSON.stringify(
            (message.attachments || []).map((attachment) => ({
                name: attachment.name,
                contentType: attachment.contentType,
                base64: attachment.base64,
            })),
        );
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
        const response = await window.finoraApi.request("/notifications");
        if (!Array.isArray(response.data))
            throw new Error("O servidor devolveu notificações num formato inválido.");
        const existingIds = new Set(notificationCards.map((card) => card.dataset.serverNotificationId));
        response.data.forEach((notification) => {
            const isNew = !existingIds.has(notification.id);
            addInboxNotification(notification, inboxInitialLoadComplete && isNew);
            if (isNew) existingIds.add(notification.id);
        });
        sortInboxNotificationCards();
        persistReadState();
        renderNotifications();
        inboxInitialLoadComplete = true;
    } catch (error) {
        console.error("Finora inbox notifications could not be loaded.", error);
        notificationActionFeedback.textContent =
            `Não foi possível carregar as notificações: ${error.message}`;
        renderNotifications();
    }
}

function sortInboxNotificationCards() {
    const shells = [...notificationList.querySelectorAll(".notification-swipe-shell")];
    shells.sort((leftShell, rightShell) => {
        const leftCard = leftShell.querySelector("[data-inbox-notification]");
        const rightCard = rightShell.querySelector("[data-inbox-notification]");
        const leftTime = Date.parse(leftCard?.dataset.messageCreatedAt || "") || 0;
        const rightTime = Date.parse(rightCard?.dataset.messageCreatedAt || "") || 0;
        return rightTime - leftTime;
    }).forEach((shell) => notificationList.insertBefore(shell, notificationEmpty));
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
        if (!shell) return true;
        shell.classList.remove("notification-arriving");
        card.classList.remove("notification-arriving-card");
        void card.offsetWidth;
        shell.classList.add("notification-arriving");
        card.classList.add("notification-arriving-card");
        const finishArrival = () => {
            shell.classList.remove("notification-arriving");
            card.classList.remove("notification-arriving-card");
        };
        card.addEventListener("animationend", (event) => {
            if (event.animationName === "notification-inbox-card-arrival") finishArrival();
        }, { once: true });
        window.setTimeout(finishArrival, 820);
    }
    if (notification.readAt) readNotificationIds.add(notification.id);
    sortInboxNotificationCards();
    return true;
}

async function loadOutboundMessages() {
    try {
        const response = await window.finoraApi.request("/messages");
        if (!Array.isArray(response.data))
            throw new Error("O servidor devolveu mensagens num formato inválido.");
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
    notificationCards.forEach((card) => {
        card.classList.toggle("is-selection-mode", isSelectingNotifications);
        const selection = card.querySelector(".notification-select");
        if (isSelectingNotifications) selection?.removeAttribute("hidden");
        else selection?.setAttribute("hidden", "");
        void card.offsetWidth;
    });
    outboundCards.forEach((card) => {
        card.classList.toggle("is-selection-mode", isSelectingNotifications);
        const selection = card.querySelector(".notification-select");
        if (isSelectingNotifications) selection?.removeAttribute("hidden");
        else selection?.setAttribute("hidden", "");
        void card.offsetWidth;
    });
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

const recipientPicker = document.getElementById("notificationRecipientPicker");

function setRecipientTarget(row) {
    const kind = row.querySelector(".notification-recipient-kind").value;
    const target = row.querySelector(".notification-recipient-target");
    const email = row.querySelector(".notification-recipient-email");
    target.replaceChildren();
    target.hidden = kind === "email";
    email.hidden = kind !== "email";
    target.required = kind !== "email";
    email.required = kind === "email";

    const options = kind === "user"
        ? notificationRecipientUsers
            .filter((user) => user.status === "active")
            .map((user) => [String(user.id), `${user.fullName} · ${user.email}`])
        : kind === "profile"
            ? notificationRecipientProfiles.map((profile) =>
                [String(profile.id), `${profile.name} (${profile.description || "Grupo"})`])
            : kind === "company"
                ? notificationRecipientCompanies.map((company) =>
                    [String(company.id), company.name])
                : [];
    options.forEach(([value, label]) => target.add(new Option(label, value)));
    row.querySelector(".notification-recipient-remove").hidden =
        recipientPicker.querySelectorAll(".notification-recipient-row").length === 1;
}

function createRecipientRow() {
    const template = recipientPicker.querySelector(".notification-recipient-row");
    const row = template.cloneNode(true);
    row.querySelector(".notification-recipient-kind").value = "user";
    row.querySelector(".notification-recipient-email").value = "";
    setRecipientTarget(row);
    recipientPicker.append(row);
    return row;
}

function resetRecipientPicker() {
    const rows = [...recipientPicker.querySelectorAll(".notification-recipient-row")];
    rows.slice(1).forEach((row) => row.remove());
    const firstRow = rows[0];
    if (!firstRow) return;
    firstRow.querySelector(".notification-recipient-kind").value = "user";
    firstRow.querySelector(".notification-recipient-email").value = "";
    setRecipientTarget(firstRow);
}

async function loadRecipientOptions() {
    if (window.finoraAuth?.isDemo) return;
    const [users, profiles, companies] = await Promise.all([
        window.finoraApi.request("/users"),
        window.finoraApi.request("/profiles"),
        window.finoraApi.request("/companies"),
    ]);
    notificationRecipientUsers = Array.isArray(users.data) ? users.data : [];
    notificationRecipientProfiles = Array.isArray(profiles.data) ? profiles.data : [];
    notificationRecipientCompanies = Array.isArray(companies.data) ? companies.data : [];
    recipientPicker.querySelectorAll(".notification-recipient-row").forEach(setRecipientTarget);
}

recipientPicker.addEventListener("change", (event) => {
    const row = event.target.closest(".notification-recipient-row");
    if (row && event.target.classList.contains("notification-recipient-kind"))
        setRecipientTarget(row);
});
recipientPicker.addEventListener("click", (event) => {
    const removeButton = event.target.closest(".notification-recipient-remove");
    if (!removeButton) return;
    const row = removeButton.closest(".notification-recipient-row");
    row.remove();
    recipientPicker.querySelectorAll(".notification-recipient-row").forEach(setRecipientTarget);
});
document.getElementById("addNotificationRecipient").addEventListener("click", () => {
    const row = createRecipientRow();
    row.querySelector(".notification-recipient-kind").focus();
});

document.getElementById("openNotificationComposer").addEventListener("click", async () => {
    try {
        await loadRecipientOptions();
    } catch (error) {
        console.error("Finora recipient options could not be loaded.", error);
        notificationActionFeedback.textContent =
            "Não foi possível carregar utilizadores, grupos e empresas.";
    }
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
document.getElementById("notificationSuccessClose").addEventListener("click", () => {
    notificationSuccessDialog.close();
});
notificationComposeDialog.addEventListener("click", (event) => {
    if (event.target === notificationComposeDialog) notificationComposeDialog.close();
});
function clearNotificationAttachments() {
    notificationAttachments = [];
    notificationAttachmentReadsPending = 0;
    document.getElementById("notificationAttachment").value = "";
    document.getElementById("notificationFileAttachment").value = "";
    document.getElementById("notificationAttachmentPreview").hidden = true;
    document.getElementById("notificationAttachmentPreview").replaceChildren();
}

notificationComposeDialog.addEventListener("close", () => {
    notificationComposeForm.reset();
    resetRecipientPicker();
    clearNotificationAttachments();
    document.getElementById("notificationEmojiPicker").hidden = true;
});
notificationComposeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!notificationComposeForm.reportValidity()) return;
    if (notificationAttachmentReadsPending > 0) {
        notificationActionFeedback.textContent =
            "A aguardar que as imagens e os ficheiros sejam preparados…";
        return;
    }
    const channel = document.getElementById("notificationChannel");
    const recipientEmails = [];
    recipientPicker.querySelectorAll(".notification-recipient-row").forEach((row) => {
        const kind = row.querySelector(".notification-recipient-kind").value;
        if (kind === "email") {
            const email = row.querySelector(".notification-recipient-email").value.trim();
            if (email) recipientEmails.push(email);
            return;
        }
        const targetId = Number(row.querySelector(".notification-recipient-target").value);
        if (kind === "user") {
            const user = notificationRecipientUsers.find((item) => item.id === targetId);
            if (user) recipientEmails.push(user.email);
        } else if (kind === "profile") {
            const profile = notificationRecipientProfiles.find((item) => item.id === targetId);
            if (profile) {
                notificationRecipientUsers
                    .filter((user) => user.status === "active" && user.profileName === profile.name)
                    .forEach((user) => recipientEmails.push(user.email));
            }
        } else if (kind === "company") {
            const company = notificationRecipientCompanies.find((item) => item.id === targetId);
            if (company?.email) recipientEmails.push(company.email);
            else if (channel.value === "in-app") {
                notificationRecipientUsers
                    .filter((user) => user.status === "active")
                    .forEach((user) => recipientEmails.push(user.email));
            }
        }
    });
    const recipients = [...new Set(recipientEmails)].join(", ");
    if (!recipients) {
        notificationActionFeedback.textContent =
            "Seleccione pelo menos um destinatário válido.";
        return;
    }
    const message = {
        recipients,
        channel: channel.value,
        subject: document.getElementById("notificationSubject").value.trim(),
        body: document.getElementById("notificationMessage").value.trim(),
        attachments: channel.value === "email"
            ? notificationAttachments.map(({ name, contentType, base64 }) =>
                ({ name, contentType, base64 }))
            : [],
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
        clearNotificationAttachments();
        document.getElementById("notificationEmailTools").hidden = true;
        notificationComposeDialog.close();
        notificationSuccessTitle.textContent = translate(response.data.channel === "email"
            ? "E-mail enviado com sucesso"
            : "A sua notificação foi enviada");
        if (notificationSuccessDialog.open) notificationSuccessDialog.close();
        window.setTimeout(() => {
            if (!notificationSuccessDialog.open) notificationSuccessDialog.showModal();
        }, 180);
    } catch (error) {
        console.error("Finora outgoing message could not be recorded.", error);
        notificationActionFeedback.textContent =
            `Não foi possível registar a mensagem: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }
});
document.getElementById("notificationChannel").addEventListener("change", (event) => {
    const isEmail = event.target.value === "email";
    document.getElementById("notificationRecipientHelp").textContent = isEmail
        ? "Escolha utilizadores, grupos, empresas ou indique endereços de e-mail."
        : "Escolha utilizadores ou grupos activos desta empresa.";
    document.getElementById("notificationEmailTools").hidden = !isEmail;
    if (!isEmail) {
        clearNotificationAttachments();
        document.getElementById("notificationEmojiPicker").hidden = true;
    }
});
document.getElementById("notificationEmojiButton").addEventListener("click", () => {
    const picker = document.getElementById("notificationEmojiPicker");
    picker.hidden = !picker.hidden;
});
const notificationEmojiPicker = document.getElementById("notificationEmojiPicker");
const notificationEmojiGrid = document.getElementById("notificationEmojiGrid");

function renderNotificationEmojiCategory(category) {
    const emojis = notificationEmojiCategories[category] || notificationEmojiCategories.smileys;
    const buttons = emojis.map((emoji) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.emoji = emoji;
        button.setAttribute("aria-label", `Adicionar ${emoji}`);
        button.textContent = emoji;
        return button;
    });
    notificationEmojiGrid.replaceChildren(...buttons);
    notificationEmojiGrid.scrollTop = 0;
}

notificationEmojiPicker.addEventListener("click", (event) => {
    const categoryButton = event.target.closest("[data-emoji-category]");
    if (categoryButton) {
        notificationEmojiPicker
            .querySelectorAll("[data-emoji-category]")
            .forEach((button) => button.classList.toggle("is-active", button === categoryButton));
        renderNotificationEmojiCategory(categoryButton.dataset.emojiCategory);
        return;
    }
    const emojiButton = event.target.closest("[data-emoji]");
    if (!emojiButton) return;
    const message = document.getElementById("notificationMessage");
    message.setRangeText(emojiButton.dataset.emoji, message.selectionStart, message.selectionEnd, "end");
    message.focus();
    notificationEmojiPicker.hidden = true;
});

document.addEventListener("click", (event) => {
    if (notificationEmojiPicker.hidden) return;
    if (!event.target.closest("#notificationEmojiPicker")
        && !event.target.closest("#notificationEmojiButton")) {
        notificationEmojiPicker.hidden = true;
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") notificationEmojiPicker.hidden = true;
});
renderNotificationEmojiCategory("smileys");

function readNotificationAttachment(file) {
    notificationAttachmentReadsPending++;
    const submitButton = notificationComposeForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    const reader = new FileReader();
    reader.onload = () => {
        notificationAttachments.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            name: file.name,
            contentType: file.type || "application/octet-stream",
            base64: String(reader.result).split(",")[1] || "",
        });
        notificationAttachmentReadsPending--;
        submitButton.disabled = notificationAttachmentReadsPending > 0;
        renderAttachmentPreview();
    };
    reader.onerror = () => {
        notificationAttachmentReadsPending--;
        submitButton.disabled = notificationAttachmentReadsPending > 0;
        notificationActionFeedback.textContent =
            `Não foi possível preparar o ficheiro ${file.name}.`;
    };
    reader.readAsDataURL(file);
}

document.getElementById("notificationAttachment").addEventListener("change", (event) => {
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    if (notificationAttachments.length + files.length > 10) {
        notificationActionFeedback.textContent = "Pode adicionar no máximo 10 ficheiros.";
        event.target.value = "";
        return;
    }
    files.forEach((file) => {
        if (!file.type.startsWith("image/")) {
            notificationActionFeedback.textContent = "Seleccione apenas ficheiros de imagem.";
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            notificationActionFeedback.textContent = `${file.name} excede o limite de 10 MB.`;
            return;
        }
        readNotificationAttachment(file);
    });
    event.target.value = "";
});

document.getElementById("notificationFileAttachment").addEventListener("change", (event) => {
    const files = [...(event.target.files || [])];
    if (notificationAttachments.length + files.length > 10) {
        notificationActionFeedback.textContent = "Pode adicionar no máximo 10 ficheiros.";
        event.target.value = "";
        return;
    }
    files.forEach((file) => {
        if (file.size > 10 * 1024 * 1024) {
            notificationActionFeedback.textContent = `${file.name} excede o limite de 10 MB.`;
            return;
        }
        readNotificationAttachment(file);
    });
    event.target.value = "";
});

function renderAttachmentPreview() {
    const preview = document.getElementById("notificationAttachmentPreview");
    preview.replaceChildren();
    notificationAttachments.slice(0, 10).forEach((attachment) => {
        const chip = document.createElement("span");
        chip.className = "notification-attachment-chip";
        chip.dataset.attachmentId = attachment.id;
        if (attachment.contentType.startsWith("image/")) {
            const image = document.createElement("img");
            image.src = `data:${attachment.contentType};base64,${attachment.base64}`;
            image.alt = "";
            chip.append(image);
        }
        const name = document.createElement("span");
        name.textContent = attachment.name;
        chip.append(name);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "notification-attachment-remove";
        remove.dataset.removeAttachment = attachment.id;
        remove.setAttribute("aria-label", `Remover ${attachment.name}`);
        remove.textContent = "×";
        chip.append(remove);
        preview.append(chip);
    });
    preview.hidden = notificationAttachments.length === 0;
}

document.getElementById("notificationAttachmentPreview").addEventListener("click", (event) => {
    const removeButton = event.target.closest("[data-remove-attachment]");
    if (!removeButton) return;
    const attachmentId = removeButton.dataset.removeAttachment;
    notificationAttachments = notificationAttachments.filter((attachment) =>
        attachment.id !== attachmentId);
    renderAttachmentPreview();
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
window.setInterval(() => {
    if (!document.hidden) void loadInboxNotifications();
}, 10000);
window.setInterval(() => {
    if (!document.hidden) void loadOutboundMessages();
}, 10000);
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
        void loadInboxNotifications();
        void loadOutboundMessages();
    }
});
renderNotifications();
window.finoraAuth?.ready.then((user) => {
    if (user) {
        void loadInboxNotifications();
        void loadOutboundMessages();
    }
});
